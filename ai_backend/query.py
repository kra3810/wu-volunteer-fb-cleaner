"""Read-only compound queries. The model receives aggregates, never feature rows."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

Category = Literal["ภาวะผู้นำ","ใจอาสา","ชั่วโมงทุน","กตัญญู","วินัย","แก้คะแนนรู้วินัย","แก้ความประพฤติ","รักชาติ","ไม่ได้ระบุ","อื่นๆ"]
Flag = Literal["hidden","duplicate","incomplete","active","reply","valid","missing_id","missing_name","missing_surname","missing_category"]
QueryField = Literal["hidden","duplicate","incomplete","active","reply","valid","missing_id","missing_name","missing_surname","missing_category","category","team","sequence"]
GroupField = Literal["none","category","team","sequence","hidden","duplicate","incomplete","active","reply","valid","missing_id","missing_name","missing_surname","missing_category"]

class FeatureRow(BaseModel):
    model_config=ConfigDict(extra="forbid")
    student_ref: int | None = Field(ge=1,le=20000)
    hidden: bool
    duplicate: bool
    incomplete: bool
    active: bool
    reply: bool
    valid: bool
    missing_id: bool
    missing_name: bool
    missing_surname: bool
    missing_category: bool
    category: Category
    team: int | None = Field(ge=1,le=1000000)
    sequence: int | None = Field(ge=1,le=1000000)

class Condition(BaseModel):
    model_config=ConfigDict(extra="forbid")
    field: QueryField
    operator: Literal["eq","ne","gt","gte","lt","lte"]
    value: str = Field(max_length=50)

BOOL_FIELDS={"hidden","duplicate","incomplete","active","reply","valid","missing_id","missing_name","missing_surname","missing_category"}
CATEGORIES={"ภาวะผู้นำ","ใจอาสา","ชั่วโมงทุน","กตัญญู","วินัย","แก้คะแนนรู้วินัย","แก้ความประพฤติ","รักชาติ","ไม่ได้ระบุ","อื่นๆ"}

def predicate(c):
    field,op,value=c.field,c.operator,c.value
    if field in BOOL_FIELDS:
        if value not in ("true","false") or op not in ("eq","ne"):raise ValueError("Boolean fields require true/false and eq/ne")
        target=value=="true"
    elif field=="category":
        if value not in CATEGORIES or op not in ("eq","ne"):raise ValueError("Use a supported category and eq/ne")
        target=value
    else:
        target=int(value)
        if not 1<=target<=1000000:raise ValueError("Number out of range")
    def matches(row):
        actual=row[field]
        if actual is None:return False
        if op=="eq":return actual==target
        if op=="ne":return actual!=target
        if op=="gt":return actual>target
        if op=="gte":return actual>=target
        if op=="lt":return actual<target
        return actual<=target
    return matches

def count(rows):
    return {"rows":len(rows),"distinct_valid_students":len({r["student_ref"] for r in rows if r["valid"] and r["student_ref"] is not None})}

def query_records(data,scope,conditions,group_by):
    if not data:return {"error":"ยังไม่มีข้อมูล"}
    rows=data.get("features" if scope=="all" else "view_features")
    if rows is None:return {"error":"ไม่มีข้อมูลรายละเอียดในขอบเขตนี้ หรือเกินขีดจำกัด 10000 แถว"}
    if len(conditions)>8:return {"error":"รองรับไม่เกิน 8 เงื่อนไข"}
    try:checks=[predicate(c) for c in conditions]
    except (ValueError,TypeError):return {"error":"เงื่อนไขไม่ถูกต้อง โปรดตรวจชื่อฟิลด์ ตัวดำเนินการ และค่า"}
    matched=[r for r in rows if all(check(r) for check in checks)]
    result={"scope":scope,**count(matched),"conditions":[c.model_dump() for c in conditions]}
    if group_by!="none":
        groups={}
        for row in matched:groups.setdefault(row[group_by],[]).append(row)
        ranked=sorted(groups.items(),key=lambda item:(-len(item[1]),str(item[0])))
        result.update(group_by=group_by,group_count=len(ranked),groups=[{"value":k,**count(v)} for k,v in ranked[:30]],groups_truncated=len(ranked)>30)
    return result

def hidden_evidence(data,scope="all"):
    """Mutually exclusive observations, not historical causes."""
    if not data:return {"error":"ยังไม่มีข้อมูล"}
    rows=data.get("features" if scope=="all" else "view_features")
    if rows is None:return {"error":"ไม่มีข้อมูลรายแถวในขอบเขตนี้"}
    hidden=[r for r in rows if r["hidden"]]
    groups={"duplicate":0,"reply_not_duplicate":0,"main_no_sequence":0,"main_has_sequence":0}
    for r in hidden:
        key="duplicate" if r["duplicate"] else "reply_not_duplicate" if r["reply"] else "main_no_sequence" if r["sequence"] is None else "main_has_sequence"
        groups[key]+=1
    return {"hidden_rows":len(hidden),"exclusive_observations":groups,
            "rules":{"duplicate":"มีสถานะส่งซ้ำ อาจเกี่ยวกับกฎตรวจรายการซ้ำ แต่ยังต้องตรวจหลักฐานรายแถว",
                     "reply_not_duplicate":"เป็นเมนต์ย่อยที่ถูกซ่อนตามเงื่อนไขการแสดงผล",
                     "main_no_sequence":"ไม่พบเลขลำดับในแถวนี้ อาจเกิดจากการกำหนดเลขทีม/ลำดับหรือรายการเกินช่วงที่ระบบแสดง",
                     "main_has_sequence":"อาจถูกซ่อนเองหรือสถานะเปลี่ยนภายหลัง ไม่สามารถระบุสาเหตุจากสถานะปัจจุบัน"},
            "limitation":"ข้อมูลเก่าเก็บ isFaded ไม่ได้เก็บประวัติเหตุผล จึงเป็นหลักฐานจากสถานะปัจจุบัน ไม่ใช่การยืนยันสาเหตุในอดีต"}

def hidden_answer(data,scope="all"):
    evidence=hidden_evidence(data,scope)
    if "error" in evidence:return evidence["error"]
    total=evidence["hidden_rows"]
    if not total:return "ไม่พบแถวที่ถูกซ่อนในขอบเขตนี้"
    labels={"duplicate":"รายการที่ถูกทำเครื่องหมายส่งซ้ำ","reply_not_duplicate":"เมนต์ย่อยที่ไม่ถูกทำเครื่องหมายซ้ำ","main_no_sequence":"เมนต์ที่ไม่ใช่เมนต์ย่อยและไม่มีเลขลำดับ","main_has_sequence":"เมนต์ที่ไม่ใช่เมนต์ย่อยและมีเลขลำดับ"}
    groups=evidence["exclusive_observations"]
    ranked=sorted(groups,key=lambda k:-groups[k])
    highest=groups[ranked[0]]
    leaders=[k for k in ranked if groups[k]==highest]
    head=("กลุ่มที่พบมากที่สุดคือ "+" และ ".join(labels[k] for k in leaders)+f" ({highest} แถวต่อกลุ่ม)" if len(leaders)>1 else f"กลุ่มที่พบมากที่สุดคือ {labels[leaders[0]]} ({highest}/{total} แถว)")
    lines=[head]
    for k in ranked:
        if groups[k]:lines.append(f"• {labels[k]}: {groups[k]} แถว — {evidence['rules'][k]}")
    lines.append("ยังยืนยันเหตุผลการซ่อนรายแถวไม่ได้ เพราะข้อมูลเดิมไม่บันทึกประวัติสาเหตุ")
    return "\n".join(lines)
