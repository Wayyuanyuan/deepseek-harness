"""Generate fifteen raster cases with deterministic answer keys."""
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont


def generate(destination):
    destination.mkdir(parents=True, exist_ok=False)
    font = ImageFont.load_default(size=32)
    cases = []
    palette = ("red", "green", "blue", "purple", "orange")
    for index in range(15):
        image = Image.new("RGB", (640, 400), "white")
        draw = ImageDraw.Draw(image)
        if index < 5:
            answer = f"ZX-{(index + 3) * 791}"
            draw.text((60, 90), "Order reference", font=font, fill="black")
            draw.text((60, 180), answer, font=font, fill="navy")
            question = "What is the order reference shown?"
        elif index < 10:
            winner = index - 5
            for column in range(5):
                x = 45 + column * 115
                height = 235 if column == winner else 65 + column * 22
                draw.rectangle((x, 320 - height, x + 75, 320), fill=palette[column])
                draw.text((x + 22, 333), chr(65 + column), font=font, fill="black")
            answer = chr(65 + winner)
            question = "Which letter labels the tallest bar?"
        else:
            answer = palette[index - 10]
            draw.ellipse((240, 100, 400, 260), fill=answer)
            draw.rectangle((50, 145, 150, 245), fill="gray")
            draw.polygon(((490, 245), (550, 145), (610, 245)), fill="black")
            question = "What color is the circle?"
        case_id = f"case-{index + 1:02d}"
        filename = f"{case_id}.png"
        image.save(destination / filename)
        cases.append({"id": case_id, "image": filename, "question": question, "answers": [answer]})
    (destination / "cases.json").write_text(json.dumps(cases, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
