import argparse
import math
import unicodedata
from pathlib import Path

from pypdf import PdfReader


def normalized(value):
    decomposed = unicodedata.normalize("NFKD", value.casefold())
    return "".join(char for char in decomposed if char.isalnum())


def inspect_document(path, field):
    pages = PdfReader(path).pages
    assert len(pages) == 3, (path.name, len(pages))
    for number, page in enumerate(pages, start=1):
        width, height = (float(page.mediabox.width), float(page.mediabox.height))
        assert math.isclose(width, 210 * 72 / 25.4, abs_tol=0.02), (path.name, width)
        assert math.isclose(height, 297 * 72 / 25.4, abs_tol=0.02), (path.name, height)

        runs = []

        def collect(value, transform, position, _font, _font_size):
            if value.strip():
                a, b, c, d, e, f = transform
                x, y = position[4:6]
                runs.append((value.strip(), a * x + c * y + e, b * x + d * y + f))

        extracted = page.extract_text(visitor_text=collect)
        words = normalized(extracted)
        assert "labmattaraleteia" in words, (path.name, number, "cabeçalho")
        assert "revisaoeditorialaleteia" in words, (path.name, number, "rodapé")
        assert any("labmattar" in normalized(value) and y > height * 0.8 for value, _, y in runs), (path.name, number, "posição do cabeçalho")
        folio = f"{number:02}"
        assert any(value == folio and width * 0.7 < x < width and 0 < y < height * 0.2
                   for value, x, y in runs), (path.name, number, "numeração")
        if number == 1:
            assert normalized(field) in words, (path.name, "campo editado")
            assert "conferenciafinalaleteia" in words, (path.name, "fim do texto longo")
    print(f"{path.name}: 3 páginas A4, cabeçalho, rodapé, fólios 01–03, campo editado e fim do texto longo.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    inspect_document(args.output / "proposta.pdf", "Instituição Aleteia")
    inspect_document(args.output / "documento-editorial.pdf", "Equipe Aleteia")
