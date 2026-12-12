import unittest
from run_demo import run_demo

class TestRelease(unittest.TestCase):
    def test_packaged_user_entrypoint_flow_with_restart_and_rollback(self):
        r=run_demo()
        self.assertEqual(r["outcome_restart"]["attempts"],2)
        self.assertEqual(r["outcome_restart"]["states"],["VERIFY","WAIT","DONE","DONE"])
        self.assertEqual(r["approved_staged_candidate"]["stages"][-1],"MONITOR_PASS")
        self.assertEqual(r["detected_regression"]["stages"][-1],"ROLLED_BACK")
        self.assertEqual(r["detected_regression"]["baseline"],r["detected_regression"]["final"])
        self.assertNotEqual(r["approved_staged_candidate"]["baseline"],r["approved_staged_candidate"]["final"])
        self.assertEqual(r["proactive_policy"],"DEFER_QUIET_HOURS")
if __name__=="__main__":unittest.main()
