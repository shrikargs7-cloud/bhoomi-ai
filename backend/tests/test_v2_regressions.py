"""Integration regressions; requires the real project dependencies."""
import pytest
from test_extended_rules import doc, fld
from app.discrepancy.engine import run_discrepancy_engine_with_status
from app.services.geo_overlap import analyse_overlaps


def r8(*documents):
    findings,_=run_discrepancy_engine_with_status(list(documents))
    return [f for f in findings if f.rule_id=='R8']


def mortgage(did,reference,parcel='84/1'):
    return doc(did,did+'.pdf','MORTGAGE_DEED',fld('registration_number',reference),
               fld('lender_name','Same Bank'),fld('survey_number',parcel))


def release(reference,parcel='84/1'):
    return doc('release','release.pdf','OTHER',fld('document_excerpt',reference+' discharged'),fld('survey_number',parcel))


def test_two_same_bank_mortgages_one_release():
    findings=r8(mortgage('a','MRT-2020-001'),mortgage('b','MRT-2020-002'),release('MRT-2020-001'))
    assert len(findings)==1
    assert findings[0].fields_compared['charge_registration_number']=='MRT-2020-002'


def test_unrelated_release_and_wrong_parcel_do_not_clear():
    assert len(r8(mortgage('a','MRT-2020-001'),release('MRT-1999-999')))==1
    assert len(r8(mortgage('a','MRT-2020-001'),release('MRT-2020-001','84/2')))==1


def test_base_rule_failure_does_not_erase_other_findings():
    bad=doc('bad','bad.pdf','RTC',fld('survey_number','84/1'),fld('total_extent','bad',{'unexpected':'shape'}))
    deed=doc('d','deed.pdf','SALE_DEED',fld('survey_number','84/2'))
    findings,status=run_discrepancy_engine_with_status([bad,deed])
    assert any(s['rule_id']=='R2' and s['status']=='failed' for s in status)
    assert any(f.rule_id=='R4' for f in findings)


def test_polygon_inside_excluded_hole_does_not_overlap():
    pytest.importorskip('shapely')
    outer=[[77,12],[77.01,12],[77.01,12.01],[77,12.01],[77,12]]
    hole=[[77.002,12.002],[77.008,12.002],[77.008,12.008],[77.002,12.008],[77.002,12.002]]
    inner=[[77.003,12.003],[77.007,12.003],[77.007,12.007],[77.003,12.007],[77.003,12.003]]
    features=[{'type':'Feature','properties':{'parcel_id':str(i)},'geometry':{'type':'Polygon','coordinates':coords}}
              for i,coords in enumerate(([outer,hole],[inner]))]
    report=analyse_overlaps([{'id':'layer','filename':'hole.geojson','geojson':{'type':'FeatureCollection','features':features}}])
    assert report['status']=='ok'
    assert report['overlaps']==[]
