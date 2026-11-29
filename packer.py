"""Deterministic face-coordinate packing; all coordinates use Z up, millimetres."""
from dataclasses import dataclass, asdict
from math import isclose

EPS = 1e-7

@dataclass
class Box:
    id: str
    name: str
    instance: int
    length: float
    width: float
    height: float
    weight: float
    is_fragile: bool
    x: float = 0
    y: float = 0
    z: float = 0
    rotated: bool = False
    support_ratio: float = 1
    step: int = 0


def overlap(a, b):
    return (min(a.x+a.length, b.x+b.length)-max(a.x,b.x),
            min(a.y+a.width, b.y+b.width)-max(a.y,b.y))


def feasible(box, placed, pallet):
    if box.x < -EPS or box.y < -EPS or box.x+box.length > pallet['length']+EPS or box.y+box.width > pallet['width']+EPS or box.z+box.height > pallet['max_height']+EPS:
        return False
    area = 0
    center_supported = box.z == 0
    for other in placed:
        dx, dy = overlap(box, other)
        if dx <= EPS or dy <= EPS:
            continue
        if min(box.z+box.height, other.z+other.height)-max(box.z,other.z) > EPS:
            return False
        # Fragile goods have a clear vertical column, even across an air gap.
        if other.is_fragile and box.z >= other.z+other.height-EPS:
            return False
        if box.is_fragile and other.z >= box.z+box.height-EPS:
            return False
        if isclose(other.z+other.height, box.z, abs_tol=EPS):
            if other.is_fragile or box.weight > other.weight+EPS:
                return False
            area += dx*dy  # Supporting faces are disjoint: boxes never intersect.
            cx, cy = box.x+box.length/2, box.y+box.width/2
            center_supported |= other.x-EPS <= cx <= other.x+other.length+EPS and other.y-EPS <= cy <= other.y+other.width+EPS
    box.support_ratio = 1 if box.z == 0 else min(1, area/(box.length*box.width))
    return box.support_ratio >= .75-EPS and center_supported


def unique_coordinates(values):
    coordinates = []
    for value in sorted(0.0 if abs(v) <= EPS else v for v in values):
        if not coordinates or value - coordinates[-1] > EPS:
            coordinates.append(value)
    return coordinates


def find_position(item, placed, pallet):
    # Project all face edges onto each support plane, including far-edge alignment.
    # This admits bridges over multiple coplanar boxes, unlike a 3-point-only rule.
    zs = unique_coordinates([0.0, *(b.z+b.height for b in placed if not b.is_fragile)])
    orientations = [(item['length'], item['width'], False)]
    if item['length'] != item['width']:
        orientations.append((item['width'], item['length'], True))
    for z in zs:
        candidates = []
        for length, width, rotated in orientations:
            if z+item['height'] > pallet['max_height']+EPS:
                continue
            xs = {0.0, pallet['length']-length}
            ys = {0.0, pallet['width']-width}
            for b in placed:
                xs.update((b.x, b.x+b.length, b.x-length, b.x+b.length-length))
                ys.update((b.y, b.y+b.width, b.y-width, b.y+b.width-width))
            xs = unique_coordinates(v for v in xs if -EPS <= v <= pallet['length']-length+EPS)
            ys = unique_coordinates(v for v in ys if -EPS <= v <= pallet['width']-width+EPS)
            for y in ys:
                for x in xs:
                    box = Box(**item, x=x, y=y, z=z, rotated=rotated)
                    box.length, box.width = length, width
                    if feasible(box, placed, pallet):
                        candidates.append(box)
                        break
                else:
                    continue
                break  # First feasible (y, x) is best for this orientation.
        if candidates:
            return min(candidates, key=lambda b: (b.y, b.x, -b.support_ratio, b.rotated))
    return None


def pack(pallet, items):
    expanded = []
    rejected = []
    for item in items:
        reason = None
        if item['height'] > pallet['max_height'] or not any(l <= pallet['length'] and w <= pallet['width'] for l,w in [(item['length'],item['width']),(item['width'],item['length'])]):
            reason = 'Габариты коробки превышают допустимые размеры паллеты'
        elif pallet.get('max_weight') is not None and item['weight'] > pallet['max_weight']:
            reason = 'Вес одной коробки превышает грузоподъёмность паллеты'
        if reason:
            rejected.append(dict(id=item['id'], quantity=item['quantity'], reason=reason))
            continue
        for i in range(item['quantity']):
            expanded.append({k:v for k,v in item.items() if k != 'quantity'} | {'instance': i+1})
    expanded.sort(key=lambda b: (b['is_fragile'], -b['weight'], -b['length']*b['width'], -b['length']*b['width']*b['height'], b['id'], b['instance']))
    pallets = []
    for item in expanded:
        for state in pallets:
            if pallet.get('max_weight') is not None and state['total_weight']+item['weight'] > pallet['max_weight']+EPS:
                continue
            box = find_position(item, state['boxes'], pallet)
            if box:
                break
        else:
            state = {'boxes': [], 'total_weight': 0.0}
            pallets.append(state)
            box = find_position(item, [], pallet)
        if box is None:
            raise RuntimeError('A prevalidated box could not be placed')
        box.step = len(state['boxes'])+1
        state['boxes'].append(box)
        state['total_weight'] += box.weight
    result = []
    for n, state in enumerate(pallets, 1):
        boxes = state['boxes']
        volume = sum(b.length*b.width*b.height for b in boxes)
        result.append(dict(id=n, total_weight=round(state['total_weight'],6),
                           volume_utilization=round(100*volume/(pallet['length']*pallet['width']*pallet['max_height']),2),
                           used_height=max(b.z+b.height for b in boxes), boxes=[asdict(b) for b in boxes]))
    return dict(pallet=pallet, pallets=result, unplaced=rejected,
                packed_count=sum(len(p['boxes']) for p in result),
                warnings=['Вес не ограничен; неизвестный вес считается нулевым.'] if pallet.get('max_weight') is None else [],
                algorithm='Face-coordinate bottom-left heuristic; support >=75%; no tipping; fragile columns clear')
