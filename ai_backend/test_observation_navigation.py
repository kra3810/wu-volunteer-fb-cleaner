import unittest
from .agent import native_intent

class ObservationNavigationTests(unittest.TestCase):
    def test_open_and_count_are_distinct(self):
        data={"observations":{"substitutes":2,"missings":1,"withoutImage":2,"multiCategories":8}}
        for question,kind in [("พาไปดูคนที่มาแทน","substitutes"),("เปิดดูรายชื่อตกหล่น","missings"),("ขอดูคนที่ไม่ส่งรูป","withoutImage"),("แสดงรายการขอคะแนนหลายด้าน","multiCategories")]:
            r=native_intent(question,data)
            self.assertEqual(r["action"],{"kind":"observations","filter":kind})
            self.assertIn("open_observation_evidence",r["tools"])
        self.assertIsNone(native_intent("คนมาแทนกี่คน",data)["action"])
        self.assertIsNone(native_intent("วิเคราะห์คนที่มาแทน",data))
        self.assertIsNone(native_intent("ลบคนที่มาแทน",data))
