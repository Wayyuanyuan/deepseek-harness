"""Generate 30 paired-evaluation images and their deterministic answer keys."""

import json
from functools import cache
from pathlib import Path
from random import Random
import sys

from PIL import Image, ImageDraw, ImageFont


INK = "#142638"
MUTED = "#476175"
BLUE = "#285caa"
ORANGE = "#bb540e"
PANEL = "#e6eef6"


@cache
def font(size):
    return ImageFont.load_default(size=size)


def page(title, subtitle):
    image = Image.new("RGB", (1040, 680), "#f7f9fc")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, image.width, 107), fill=INK)
    draw.text((32, 16), title, font=font(38), fill="white")
    draw.text((34, 68), subtitle, font=font(19), fill="#d4e4f4")
    return image, draw


def table(draw, headings, rows, widths, x=34, y=131, row_height=38, size=21):
    for index, row in enumerate([headings, *rows]):
        top = y + index * row_height
        background = INK if index == 0 else ("white" if index % 2 else PANEL)
        foreground = "white" if index == 0 else INK
        draw.rectangle((x, top, x + sum(widths), top + row_height - 1), fill=background)
        left = x
        for value, width in zip(row, widths, strict=True):
            draw.text((left + 10, top + row_height / 2), str(value), font=font(size), fill=foreground, anchor="lm")
            left += width


def shipping_board(rng, index):
    image, draw = page("Outbound routing", f"Shipment board / batch {301 + index}")
    labels = rng.sample(["Amber", "Birch", "Cedar", "Dune", "Elm", "Flint", "Grove", "Harbor"], 4)
    numbers = rng.sample(range(1104, 9980), 4)
    selected = rng.randrange(len(labels))
    for offset, (label, number) in enumerate(zip(labels, numbers, strict=True)):
        x, y = 36 + 495 * (offset % 2), 142 + 242 * (offset // 2)
        draw.rounded_rectangle((x, y, x + 472, y + 213), radius=15, fill="white", outline="#9eb0c3", width=2)
        draw.rounded_rectangle((x + 16, y + 16, x + 456, y + 61), radius=8, fill=PANEL)
        draw.text((x + 27, y + 22), label, font=font(27), fill=INK)
        draw.text((x + 26, y + 88), f"Scan ID      {rng.randrange(2000, 9000)}", font=font(24), fill=MUTED)
        draw.text((x + 26, y + 130), f"Route ref    RX-{number}", font=font(28), fill=BLUE)
    return image, f"What is the route ref for the {labels[selected]} card?", f"RX-{numbers[selected]}"


def draw_bars(draw, labels, series, maximum):
    bottom = 590
    scale = 410 / maximum
    for value in range(0, maximum + 1, 20):
        y = bottom - value * scale
        draw.line((73, y, 1000, y), fill="#aabcce", width=2)
        draw.text((61, y), str(value), fill=MUTED, font=font(18), anchor="rm")
    width = 930 / len(labels)
    bar_width = 55 if len(series) == 2 else 73
    for index, label in enumerate(labels):
        center = 73 + (index + 0.5) * width
        draw.text((center, bottom + 32), label, fill=INK, font=font(22), anchor="mm")
        for series_index, (values, color) in enumerate(series):
            value = values[index]
            x = center + (series_index - (len(series) - 1) / 2) * (bar_width + 8)
            y = bottom - value * scale
            draw.rectangle((x - bar_width / 2, y, x + bar_width / 2, bottom), fill=color)
            draw.text((x, y - 8), str(value), fill=INK, font=font(19), anchor="mb")


def load_chart(rng, index):
    image, draw = page("Queue load by station", f"Daily operations / snapshot {index + 1}")
    labels = rng.sample(["AX", "BL", "CN", "DK", "EV", "FX", "GL", "HN"], 6)
    values = rng.sample(range(16, 94), 6)
    draw_bars(draw, labels, [(values, BLUE)], 100)
    find = min if index % 2 else max
    direction = "fewest" if find is min else "most"
    return image, f"Which station has the {direction} items in its queue?", labels[values.index(find(values))]


def invoice(rng, index):
    image, draw = page("Order review", f"Warehouse supplies / estimate {981 + index}")
    names = rng.sample(["Binder", "Cable", "Clamp", "Filter", "Hub", "Label", "Pad", "Roll", "Tray", "Valve"], 7)
    rows = [(name, rng.randint(2, 9), rng.randint(6, 26)) for name in names]
    first, second = rng.sample(rows, 2)
    credit = rng.randint(5, 30)
    table(draw, ("Item", "Quantity", "Price per unit"), rows, [338, 220, 380], x=49, row_height=50, size=27)
    draw.rounded_rectangle((49, 560, 988, 634), radius=10, fill=PANEL)
    draw.text((72, 582), f"Order credit: {credit}", font=font(29), fill=BLUE)
    question = f"Multiply quantity by unit price for {first[0]} and {second[0]} only, then subtract the order credit once. What is the net amount?"
    return image, question, str(first[1] * first[2] + second[1] * second[2] - credit)


def variance_chart(rng, index):
    image, draw = page("Capacity tracking", f"Weekly operations / review {51 + index}")
    days = ["Mon", "Tue", "Wed", "Thu", "Fri"]
    targets = rng.sample(range(37, 77), len(days))
    actuals = [target + rng.choice((-13, -9, -6, 4, 7, 11, 15)) for target in targets]
    for x, color, label in [(736, BLUE, "Actual"), (860, ORANGE, "Target")]:
        draw.rectangle((x, 132, x + 24, 156), fill=color)
        draw.text((x + 32, 133), label, fill=INK, font=font(18))
    draw_bars(draw, days, [(actuals, BLUE), (targets, ORANGE)], 100)
    first, second = sorted(rng.sample(range(len(days)), 2))
    actual = actuals[first] + actuals[second]
    target = targets[first] + targets[second]
    question = f"For {days[first]} and {days[second]} combined, how many units apart are the actual total and the target total?"
    return image, question, str(abs(actual - target))


def resolution_targets(rng, index):
    image, draw = page("Resolution times", f"Service desk / audit page {163 + index}")
    zones = ["North", "East", "South", "West"]
    wanted_zones = rng.sample(zones, 2)
    priority = rng.choice(["P1", "P2"])
    rows = [(zone, priority, "Open", 20, rng.randint(23, 49)) for zone in wanted_zones]
    rows += [
        (rng.choice(zones), rng.choice(["P1", "P2"]), rng.choice(["Open", "Closed"]), target, target + rng.randint(-10, 33))
        for target in rng.choices(range(15, 41), k=10)
    ]
    rng.shuffle(rows)
    tickets = [(f"SR-{310 + index * 30 + row}", *entry) for row, entry in enumerate(rows)]
    table(draw, ("Ticket", "Zone", "Priority", "Status", "Target (min)", "Actual (min)"), tickets,
          [145, 146, 156, 146, 190, 190], row_height=38, size=21)
    answer = sum(actual - target for zone, level, status, target, actual in rows
                 if zone in wanted_zones and level == priority and status == "Open" and actual > target)
    question = (f"Only for open {priority} tickets in {wanted_zones[0]} or {wanted_zones[1]}, count minutes above target. "
                "Ignore tickets at or below target. What is the sum of the excess minutes?")
    return image, question, str(answer)


def clock(minutes):
    hour, minute = divmod(480 + minutes, 60)
    return f"{hour:02}:{minute:02}"


def train_transfer(rng, index):
    image, draw = page("Morning connections", f"Rail planner / timetable {71 + index} / local time")
    shift = rng.randint(0, 12)
    cutoff = shift + rng.choice([7, 11, 17])
    transfer = rng.randint(7, 12)
    inbound = [(start + shift, end + shift) for start, end in [(0, 20), (8, 29), (15, 32), (20, 42), (27, 46), (34, 55), (43, 61)]]
    outbound = [(start + shift, end + shift) for start, end in [(18, 47), (29, 45), (35, 60), (40, 56), (45, 72), (51, 69), (56, 73), (63, 80)]]
    for x, label, trips, prefix in [(34, "Pine to Central", inbound, "P"), (540, "Central to Coast", outbound, "C")]:
        draw.text((x, 136), label, font=font(27), fill=BLUE)
        rows = [(f"{prefix}-{index + 1}{number + 1}", clock(start), clock(end)) for number, (start, end) in enumerate(trips)]
        table(draw, ("Service", "Depart", "Arrive"), rows, [154, 150, 150], x=x, y=181, row_height=43, size=23)
    answer = min(end for start, end in outbound
                 if any(origin >= cutoff and hub + transfer <= start for origin, hub in inbound))
    question = (f"Depart Pine at or after {clock(cutoff)} and allow at least {transfer} minutes to change at Central. "
                "What is the earliest possible arrival time at Coast? Use HH:MM.")
    return image, question, clock(answer)


def generate(destination):
    destination.mkdir(parents=True, exist_ok=False)
    rng = Random(20261201)
    cases = []
    tiers = [
        ("basic", [shipping_board, load_chart]),
        ("intermediate", [invoice, variance_chart]),
        ("advanced", [resolution_targets, train_transfer]),
    ]
    for index in range(5):
        for difficulty, renderers in tiers:
            for offset, render in enumerate(renderers):
                image, question, answer = render(rng, index)
                case_id = f"{difficulty}-{2 * index + offset + 1:02}"
                filename = f"{case_id}.png"
                image.save(destination / filename, optimize=True)
                cases.append({"id": case_id, "image": filename, "question": question, "answers": [answer], "difficulty": difficulty})
    (destination / "cases.json").write_text(json.dumps(cases, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
