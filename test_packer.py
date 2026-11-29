import unittest
import random
from unittest.mock import patch
import packer
from packer import pack, Box, feasible, overlap

P = dict(length=1200,width=800,max_height=1800,max_weight=1000)
def item(**kw):
    return dict(id='a',name='Box',length=400,width=300,height=250,weight=12.5,quantity=10,is_fragile=False)|kw
class PackingTests(unittest.TestCase):
    def validate(self, result):
        for p in result['pallets']:
            placed=[]
            for data in p['boxes']:
                box=Box(**data)
                self.assertTrue(feasible(box,placed,result['pallet']))
                self.assertGreaterEqual(box.support_ratio,.75-1e-7)
                placed.append(box)
            if result['pallet']['max_weight'] is not None:
                self.assertLessEqual(p['total_weight'],result['pallet']['max_weight']+1e-7)
    def test_coordinate_tolerance(self):
        values = packer.unique_coordinates([-1e-13, -0.0, 0, 10, 10+1e-8, 20])
        self.assertEqual(values, [0.0, 10, 20])
        self.assertEqual(str(values[0]), '0.0')
        result = pack(P | {'length': 0.3, 'width': 0.2},
                      [item(length=0.1, width=0.2, height=10, quantity=6)])
        self.validate(result)
        for pallet in result['pallets']:
            for box in pallet['boxes']:
                self.assertGreaterEqual(box['x'], 0)
                self.assertGreaterEqual(box['y'], 0)

    def test_first_feasible_position_stops_scan(self):
        unit = item(quantity=1)
        del unit['quantity']
        unit['instance'] = 1
        with patch('packer.feasible', wraps=feasible) as check:
            box = packer.find_position(unit, [], P)
        self.assertEqual((box.x, box.y), (0, 0))
        self.assertEqual(check.call_count, 2)  # One pair per orientation.

    def test_sample(self):
        r=pack(P,[item(),item(id='b',length=600,width=400,height=400,weight=3,quantity=4,is_fragile=True)])
        self.assertEqual(r['packed_count'],14);self.validate(r)
    def test_weight_split(self):
        r=pack(P|{'max_weight':20},[item(quantity=3)])
        self.assertEqual(len(r['pallets']),3);self.validate(r)
    def test_no_tipping_and_impossible(self):
        r=pack(P,[item(height=1900,quantity=2)])
        self.assertEqual(len(r['pallets']),0);self.assertEqual(r['unplaced'][0]['quantity'],2)
    def test_rotation(self):
        r=pack(P,[item(length=700,width=1100,quantity=1)])
        self.assertTrue(r['pallets'][0]['boxes'][0]['rotated']);self.validate(r)
    def test_fragile_clear(self):
        r=pack(P,[item(length=1200,width=800,quantity=3,is_fragile=True)])
        self.assertEqual(len(r['pallets']),3);self.validate(r)
    def test_support_threshold(self):
        base=Box('a','a',1,300,400,100,20,False)
        good=Box('b','b',1,400,400,100,5,False,z=100)
        bad=Box('b','b',1,401,400,100,5,False,z=100)
        self.assertTrue(feasible(good,[base],P));self.assertFalse(feasible(bad,[base],P))
        self.assertFalse(feasible(good,[],P))
    def test_bridge(self):
        bases=[Box('a','a',1,200,400,100,20,False,x=x) for x in [0,200]]
        top=Box('b','b',1,400,400,100,5,False,z=100)
        self.assertTrue(feasible(top,bases,P));self.assertEqual(top.support_ratio,1)
    def test_random_invariants(self):
        rng=random.Random(42)
        items=[item(id=str(i),length=rng.choice([200,300,400,600]),width=rng.choice([200,400]),height=rng.choice([150,250,400]),weight=rng.choice([1,5,15]),quantity=3,is_fragile=i%4==0) for i in range(12)]
        r=pack(P,items);self.assertEqual(r['packed_count'],36);self.validate(r)
    def test_no_limit(self):
        r=pack(P|{'max_weight':None},[item(weight=0,quantity=15)])
        self.assertEqual(r['packed_count'],15);self.validate(r)
if __name__=='__main__':unittest.main()
