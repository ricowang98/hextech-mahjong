import json
import sys
from mahjong.hand_calculating.hand import HandCalculator
from mahjong.hand_calculating.hand_config import HandConfig, OptionalRules
from mahjong.meld import Meld
from mahjong.constants import EAST, SOUTH, WEST, NORTH

WIND = [EAST, SOUTH, WEST, NORTH]

OPTIONS = OptionalRules(
    has_open_tanyao=True,
    has_aka_dora=False,
    has_double_yakuman=True,
    kazoe_limit=0,
    kiriage=False,
    fu_for_open_pinfu=True,
    fu_for_pinfu_tsumo=False,
)

calc = HandCalculator()


def build_meld(m):
    t = m["type"]
    if t == "chi":
        return Meld(meld_type=Meld.CHI, tiles=m["ids"], opened=True)
    if t == "pon":
        return Meld(meld_type=Meld.PON, tiles=m["ids"], opened=True)
    if t == "kan":
        return Meld(meld_type=Meld.KAN, tiles=m["ids"], opened=True)
    if t == "ankan":
        return Meld(meld_type=Meld.KAN, tiles=m["ids"], opened=False)
    raise ValueError(t)


cases = json.load(open(sys.argv[1]))
out = []
for c in cases:
    melds = [build_meld(m) for m in c["melds"]]
    cfg = HandConfig(
        is_tsumo=c["isTsumo"],
        player_wind=WIND[c["seatWind"]],
        round_wind=WIND[c["roundWind"]],
        options=OPTIONS,
    )
    try:
        r = calc.estimate_hand_value(c["tiles136"], c["winTile136"], melds=melds, config=cfg)
    except Exception as e:  # noqa
        out.append({"id": c["id"], "error": f"{type(e).__name__}: {e}"})
        continue
    if r.error:
        out.append({"id": c["id"], "error": str(r.error)})
    else:
        out.append(
            {
                "id": c["id"],
                "han": r.han,
                "fu": r.fu,
                "yaku": [y.name for y in r.yaku],
                "cost": r.cost.get("main"),
            }
        )

json.dump(out, open(sys.argv[2], "w"))
print("evaluated", len(out))
