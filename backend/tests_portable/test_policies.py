"""Real dependency-free tests of safety policies used by the application.

These are NOT substitutes for the FastAPI/SQLAlchemy/Shapely integration suite.
Run: PYTHONPATH=backend python3 -m unittest discover -s backend/tests_portable -v
"""
import copy
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as Obj
from app.core.charges import compatible, matched_charges, reference_tokens, is_release
from app.core.evidence import (digest, evidence_snapshot, review_valid, stable_finding_id,
                               binding_for_document, binding_valid, resolution_document_relevant)
from app.core.geometry import polygon_parts, parcel_identity, validate_crs
from bhoomibench.generate import generate
from bhoomibench.validate import validate
from bhoomibench.train import train_doc, doc_predict, train_entity, entity_predict, metrics
from bhoomibench.augment import rotate_box


def document(did='d1', kind='RTC', value='84/1'):
    return Obj(id=did, file_hash='a'*64, version=1, doc_type=kind,status='extracted',injection_warning=None,
        extracted_fields=[Obj(field_name='survey_number',page=1,original_text=value,normalized_value=value,
                              reviewer_value=None,verification_status='unverified',bounding_box=None,confidence=.9)])


class ChargeTests(unittest.TestCase):
    def setUp(self):
        self.a={'key':'one','references':{'MRT-2020-001'},'lender':'Same Bank','parcel':'84/1'}
        self.b={**self.a,'key':'two','references':{'MRT-2020-002'}}

    def test_same_bank_one_discharge(self):
        self.assertEqual(matched_charges([self.a,self.b],[{'references':{'MRT-2020-001'},'lender':'Same Bank'}]),{'one'})

    def test_bank_alone_never_clears(self):
        self.assertEqual(matched_charges([self.a],[{'references':set(),'lender':'Same Bank'}]),set())

    def test_unrelated_single_charge(self):
        self.assertFalse(compatible(self.a,{'references':{'MRT-1999-000'}}))

    def test_wrong_parcel_blocks_exact_reference(self):
        self.assertFalse(compatible(self.a,{'references':self.a['references'],'parcel':'84/2'}))

    def test_wrong_lender_blocks_exact_reference(self):
        self.assertFalse(compatible(self.a,{'references':self.a['references'],'lender':'Other Bank'}))

    def test_ambiguous_release_clears_neither(self):
        self.assertEqual(matched_charges([self.a,self.b],[{'references':self.a['references']|self.b['references']}]),set())

    def test_duplicate_charge_representations(self):
        self.assertEqual(matched_charges([self.a,dict(self.a)],[{'references':self.a['references']}]),{'one'})

    def test_release_before_charge(self):
        self.assertFalse(compatible({**self.a,'date':2},{'references':self.a['references'],'date':1}))

    def test_reference_token_boundary(self):
        self.assertEqual(reference_tokens('Released MRT-2020-001; not MRT-2020-0019.'),{'MRT-2020-001','MRT-2020-0019'})

    def test_kannada_reference_digits(self):
        self.assertEqual(reference_tokens('MRT-೨೦೨೦-೦೦೧ discharged'), {'MRT-2020-001'})

    def test_negated_release(self):
        self.assertFalse(is_release('Mortgage not discharged'))
        self.assertFalse(is_release('Awaiting loan closed confirmation'))
        self.assertTrue(is_release('MRT-2020-001 discharged'))


class EvidenceTests(unittest.TestCase):
    def test_canonical_order(self):
        self.assertEqual(digest({'a':1,'b':2}),digest({'b':2,'a':1}))

    def test_doc_reorder_does_not_change_snapshot(self):
        a,b=document(),document('d2');self.assertEqual(evidence_snapshot([a,b]),evidence_snapshot([b,a]))

    def test_every_consequential_change_invalidates(self):
        original=document(); fingerprint=evidence_snapshot([original])
        for name,value in [('file_hash','b'*64),('version',2),('status','error')]:
            changed=copy.deepcopy(original);setattr(changed,name,value)
            self.assertNotEqual(evidence_snapshot([changed]),fingerprint)
        changed=copy.deepcopy(original);changed.extracted_fields[0].reviewer_value='84/2'
        self.assertNotEqual(evidence_snapshot([changed]),fingerprint)

    def test_same_rule_different_issue_cannot_inherit_review(self):
        prior={'issue_key':'R8:A','evidence_fingerprint':'abc'}
        self.assertFalse(review_valid(prior,'R8:B','abc'))
        self.assertFalse(review_valid(prior,'R8:A','changed'))
        self.assertTrue(review_valid(prior,'R8:A','abc'))

    def test_old_unbound_approval_is_invalid(self):
        self.assertFalse(review_valid({'issue_key':'R8:A'},'R8:A','abc'))

    def test_stable_issue_ids(self):
        self.assertEqual(stable_finding_id('R8','A'),stable_finding_id('R8','A'))
        self.assertNotEqual(stable_finding_id('R8','A'),stable_finding_id('R8','B'))

    def test_binding_exact_document_version_hash_fields_issue_run(self):
        d=document();b=binding_for_document('R8:A',d,'RUN-1');self.assertTrue(binding_valid(b,'R8:A',d))
        for key,value in [('file_hash','new'),('version',2),('issue_key','R8:B'),('analysis_run_id','')]:
            changed={**b,key:value};self.assertFalse(binding_valid(changed,'R8:A',d))

    def test_unrelated_death_certificate_cannot_resolve_mortgage(self):
        self.assertFalse(resolution_document_relevant({'rule_id':'R8','fields':{'charge_registration_number':'MRT-2020-001'}},document(kind='DEATH_CERTIFICATE')))

    def test_issue_specific_release_evidence(self):
        d=document(kind='DISCHARGE_DEED',value='MRT-2020-001 discharged')
        context={'rule_id':'R8','fields':{'charge_registration_number':'MRT-2020-001'}}
        self.assertTrue(resolution_document_relevant(context,d))


class GeometryTests(unittest.TestCase):
    def setUp(self):
        self.ring=[[77,12],[77.01,12],[77.01,12.01],[77,12]]

    def test_holes_preserved(self):
        geometry={'type':'Polygon','coordinates':[self.ring,[[77.001,12.001],[77.002,12.001],[77.002,12.002],[77.001,12.001]]]}
        self.assertEqual(len(polygon_parts(geometry)[0]),2)

    def test_multipolygon_parts_preserved(self):
        self.assertEqual(len(polygon_parts({'type':'MultiPolygon','coordinates':[[self.ring],[self.ring]]})),2)

    def test_bad_coordinates_rejected(self):
        for point in [['77',12],[True,12],[float('nan'),12],[181,12],[77,-91],[77],None]:
            ring=copy.deepcopy(self.ring);ring[1]=point
            with self.subTest(point=point),self.assertRaises(ValueError): polygon_parts({'type':'Polygon','coordinates':[ring]})

    def test_unclosed_or_short_rings_rejected(self):
        for ring in [self.ring[:-1],[[0,0]]*4]:
            with self.assertRaises(ValueError):polygon_parts({'type':'Polygon','coordinates':[ring]})

    def test_unsupported_crs_rejected(self):
        with self.assertRaises(ValueError):validate_crs({'crs':{'properties':{'name':'EPSG:3857'}}})

    def test_parcel_identity_scoped_by_location(self):
        a={'properties':{'survey_number':'84/1','village':'A'}};b={'properties':{'survey_number':'84/1','village':'B'}}
        self.assertNotEqual(parcel_identity(a,{}),parcel_identity(b,{}))

    def test_rotated_boxes_clipped_and_flagged(self):
        box,clipped=rotate_box([0,0,20,20],45,100,100)
        self.assertTrue(clipped);self.assertTrue(all(n>=0 for n in box))


class DatasetModelTests(unittest.TestCase):
    def test_seed_reproducibility_and_validation(self):
        with tempfile.TemporaryDirectory() as a,tempfile.TemporaryDirectory() as b:
            generate(a,cases=20,gis=6,pairs=20);generate(b,cases=20,gis=6,pairs=20)
            self.assertEqual((Path(a)/'documents.jsonl').read_bytes(),(Path(b)/'documents.jsonl').read_bytes())
            self.assertTrue(validate(a)['valid'])
            p=next((Path(a)/'pages').glob('*.svg'));p.write_text('corrupted')
            self.assertFalse(validate(a)['valid'])

    def test_model_unknown_abstention(self):
        model=train_doc([{'document_type':'RTC','text':'RTC recorded owner'}])
        self.assertEqual(doc_predict(model,'unrelated gibberish zebra')[0],'unknown')

    def test_model_training_learns_not_constant(self):
        model=train_doc([{'document_type':'RTC','text':'RTC recorded owner'}]*10+[{'document_type':'SALE','text':'sale deed transfer'}]*10)
        self.assertEqual(doc_predict(model,'RTC recorded owner')[0],'RTC')
        self.assertEqual(doc_predict(model,'sale deed transfer')[0],'SALE')

    def test_same_name_cannot_auto_merge(self):
        a={'name':'Same Name','father':'A','reference':'ID1'};b={'name':'Same Name','father':'B','reference':'ID2'}
        model={'weights':[20]*6,'threshold':.5}
        self.assertFalse(entity_predict(model,a,b)[0])

    def test_metric_counts_false_negatives(self):
        m=metrics([True,True,False],[True,False,False]);self.assertEqual(m['per_class']['True']['recall'],.5)


if __name__=='__main__':unittest.main()
