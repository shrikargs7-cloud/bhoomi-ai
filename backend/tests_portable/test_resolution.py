"""Exercise the actual pure planner across all application status values."""
import unittest
from app.resolution.planner import APPLICATION_STATUSES, closed_steps, goal_verdict, merge_progress
from app.discrepancy.assessability import assess_rules


def step():
    return {"key":"issue:R8:charge1","blocks_goal":True,"application_status":"not_started",
            "verification_status":"unverified","finding_active":True,"evidence_status":"none"}


class PlannerTests(unittest.TestCase):
    def test_every_farmer_status_keeps_active_blocker(self):
        for status in APPLICATION_STATUSES:
            with self.subTest(status=status):
                s=step();s['application_status']=status
                self.assertEqual(goal_verdict([s])['blocking_open'],1)

    def test_every_farmer_status_keeps_vanished_blocker(self):
        for status in APPLICATION_STATUSES:
            with self.subTest(status=status):
                s=step();s['application_status']=status
                closed=closed_steps([],{s['key']:s},evidence_added=True)
                self.assertEqual(goal_verdict([],closed)['blocking_open'],1)

    def test_unrelated_upload_does_not_resolve(self):
        s=step();s['evidence_document_ids']=['unrelated-death-certificate']
        closed=closed_steps([],{s['key']:s},evidence_added=True)
        self.assertEqual(closed[0]['resolution_state'],'unconfirmed')

    def test_reviewer_rejection_has_precedence(self):
        s=step();s.update(verification_status='verified_unresolved',evidence_document_ids=['new-upload'])
        self.assertEqual(goal_verdict([],closed_steps([],{s['key']:s},True))['blocking_open'],1)

    def test_stale_approval_does_not_resolve(self):
        s=step();s.update(verification_status='verified_resolved',verification_valid=True,
                         verified_fingerprint='old',current_fingerprint='new')
        self.assertEqual(goal_verdict([s])['blocking_open'],1)
        self.assertEqual(goal_verdict([],closed_steps([],{s['key']:s}))['blocking_open'],1)

    def test_exact_bound_approval_resolves(self):
        s=step();s.update(verification_status='verified_resolved',verification_valid=True,
                         verified_fingerprint='same',current_fingerprint='same')
        self.assertEqual(goal_verdict([s])['blocking_open'],0)
        self.assertEqual(goal_verdict([],closed_steps([],{s['key']:s}))['verified_resolved'],1)

    def test_missing_evidence_never_passes(self):
        rows=assess_rules([],[],[{'rule_id':'R8','status':'ok','findings':0}])
        self.assertEqual(rows[0]['status'],'not_assessable')

    def test_failures_preserved(self):
        rows=assess_rules([],[],[{'rule_id':'R8','status':'failed','findings':0}])
        self.assertEqual(rows[0]['status'],'failed')


if __name__=='__main__':unittest.main()
