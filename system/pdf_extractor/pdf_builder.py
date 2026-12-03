import io
from datetime import datetime
import fitz
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas

PRIMARY_NAVY = colors.HexColor("#0F172A")
ACCENT_BLUE = colors.HexColor("#2563EB")
SLATE_TEXT = colors.HexColor("#334155")
MUTED_TEXT = colors.HexColor("#64748B")
CARD_BG = colors.HexColor("#F8FAFC")
BORDER_GRAY = colors.HexColor("#CBD5E1")
WARN_BG = colors.HexColor("#FEF3C7")
WARN_BORDER = colors.HexColor("#F59E0B")
WARN_TEXT = colors.HexColor("#92400E")


def _draw_header_banner(c: canvas.Canvas, width: float, height: float, title: str, subtitle: str) -> float:
    """Draw a top banner and return the next available Y coordinate."""
    banner_h = 74
    c.setFillColor(PRIMARY_NAVY)
    c.rect(0, height - banner_h, width, banner_h, stroke=0, fill=1)

    c.setFillColor(ACCENT_BLUE)
    c.rect(0, height - banner_h, 6, banner_h, stroke=0, fill=1)

    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(36, height - 34, title)

    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.setFont("Helvetica", 9.5)
    c.drawString(36, height - 53, subtitle)
    return height - banner_h - 28


def _draw_footer(c: canvas.Canvas, width: float, page_num: int, total_pages: int | None = None) -> None:
    c.setStrokeColor(BORDER_GRAY)
    c.setLineWidth(0.5)
    c.line(36, 38, width - 36, 38)

    c.setFillColor(MUTED_TEXT)
    c.setFont("Helvetica", 8.5)
    c.drawString(36, 24, "WeBWorK Assistant · Practice Question Extractor")
    label = f"Page {page_num} of {total_pages}" if total_pages else f"Page {page_num}"
    c.drawRightString(width - 36, 24, label)


def _build_not_found_pdf(total_source_pages: int) -> io.BytesIO:
    """Create a polished single-page report explaining that no practice questions were matched."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter

    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    y = _draw_header_banner(
        c,
        width,
        height,
        "Practice Question Extraction Summary",
        f"Scanned {total_source_pages} page(s) · Generated {timestamp}",
    )

    # Warning card
    card_x, card_w, card_h = 36, width - 72, 132
    card_y = y - card_h
    c.setFillColor(WARN_BG)
    c.setStrokeColor(WARN_BORDER)
    c.setLineWidth(1)
    c.roundRect(card_x, card_y, card_w, card_h, 8, stroke=1, fill=1)

    c.setFillColor(WARN_TEXT)
    c.setFont("Helvetica-Bold", 13)
    c.drawString(card_x + 18, card_y + card_h - 28, "Nothing Was Found")

    c.setFillColor(SLATE_TEXT)
    c.setFont("Helvetica", 10.5)
    body_lines = [
        "No practice questions, exercises, or numbered problems were detected in the uploaded PDF.",
        "This usually happens if the file is a scanned image without selectable text, or if questions",
        "use headings other than 'Question', 'Exercise', 'Problem', 'Q.', or numbered items (e.g., '1.').",
    ]
    text_y = card_y + card_h - 52
    for line in body_lines:
        c.drawString(card_x + 18, text_y, line)
        text_y -= 17

    # Helpful tips section
    tips_y = card_y - 28
    c.setFillColor(PRIMARY_NAVY)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(36, tips_y, "Tips for Better Results")

    tips = [
        "1. Ensure the PDF contains selectable text rather than scanned photos.",
        "2. Upload lecture notes, worksheets, or textbook problem sections.",
        "3. Check that questions end with '?' or begin with labels like 'Problem 1' or '1.'.",
    ]
    c.setFillColor(SLATE_TEXT)
    c.setFont("Helvetica", 10)
    tips_y -= 20
    for tip in tips:
        c.drawString(44, tips_y, tip)
        tips_y -= 18

    _draw_footer(c, width, page_num=1, total_pages=1)
    c.save()
    buf.seek(0)
    return buf


def _build_cover_page_bytes(matched_pages: list[int], total_source_pages: int) -> bytes:
    """Render a clean cover sheet listing extracted page numbers."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter

    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    y = _draw_header_banner(
        c,
        width,
        height,
        "Extracted Practice Questions",
        f"Found {len(matched_pages)} matching page(s) out of {total_source_pages} · {timestamp}",
    )

    page_labels = ", ".join(f"Page {idx + 1}" for idx in matched_pages)
    wrapped = simpleSplit(f"Included source pages: {page_labels}", "Helvetica", 10, width - 96)

    box_h = 44 + len(wrapped) * 15
    box_y = y - box_h
    c.setFillColor(CARD_BG)
    c.setStrokeColor(BORDER_GRAY)
    c.setLineWidth(0.8)
    c.roundRect(36, box_y, width - 72, box_h, 8, stroke=1, fill=1)

    c.setFillColor(PRIMARY_NAVY)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(48, box_y + box_h - 22, "Extraction Overview")

    c.setFillColor(SLATE_TEXT)
    c.setFont("Helvetica", 10)
    line_y = box_y + box_h - 40
    for line in wrapped:
        c.drawString(48, line_y, line)
        line_y -= 15

    _draw_footer(c, width, page_num=1, total_pages=len(matched_pages) + 1)
    c.save()
    return buf.getvalue()


def build_question_pages_pdf(
    pdf_bytes: bytes,
    page_indices: list[int],
    fallback_questions: list[str] | None = None,
) -> io.BytesIO:
    """Extract textbook pages containing practice questions into a styled PDF."""
    out_buf = io.BytesIO()

    with fitz.open(stream=pdf_bytes, filetype="pdf") as src_doc:
        total_pages = len(src_doc)
        valid_pages = sorted({idx for idx in page_indices if 0 <= idx < total_pages})

        if not valid_pages:
            return _build_not_found_pdf(total_pages)

        out_doc = fitz.open()
        cover_bytes = _build_cover_page_bytes(valid_pages, total_pages)
        with fitz.open(stream=cover_bytes, filetype="pdf") as cover_doc:
            out_doc.insert_pdf(cover_doc)

        for seq, idx in enumerate(valid_pages, start=2):
            out_doc.insert_pdf(src_doc, from_page=idx, to_page=idx)
            page = out_doc[-1]
            rect = page.rect
            badge_text = f"Source Page {idx + 1} · Extracted Page {seq} of {len(valid_pages) + 1}"
            badge_rect = fitz.Rect(rect.width - 250, 10, rect.width - 18, 28)
            page.draw_rect(badge_rect, color=(0.8, 0.84, 0.88), fill=(0.97, 0.98, 0.99), width=0.6)
            page.insert_textbox(
                badge_rect,
                badge_text,
                fontsize=8,
                fontname="helv",
                color=(0.2, 0.25, 0.33),
                align=fitz.TEXT_ALIGN_CENTER,
            )

        out_doc.save(out_buf)
        out_doc.close()
        out_buf.seek(0)
        return out_buf


def build_pdf_with_visual(questions: list[str], png_bytes: bytes | None = None) -> io.BytesIO:
    if not questions and not png_bytes:
        return _build_not_found_pdf(total_source_pages=0)

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter
    page_num = 1

    y = _draw_header_banner(
        c,
        width,
        height,
        "Practice Question Sheet",
        f"{len(questions)} question(s) extracted",
    )

    for i, q in enumerate(questions, start=1):
        wrapped = simpleSplit(f"{i}. {q.strip()}", "Helvetica", 10.5, width - 96)
        block_h = len(wrapped) * 15 + 16
        if y - block_h < 56:
            _draw_footer(c, width, page_num)
            c.showPage()
            page_num += 1
            y = height - 48

        c.setFillColor(CARD_BG)
        c.setStrokeColor(BORDER_GRAY)
        c.roundRect(36, y - block_h + 6, width - 72, block_h - 4, 6, stroke=1, fill=1)

        c.setFillColor(PRIMARY_NAVY)
        c.setFont("Helvetica", 10.5)
        text_y = y - 12
        for line in wrapped:
            c.drawString(48, text_y, line)
            text_y -= 15
        y -= block_h + 6

    if png_bytes:
        if questions:
            _draw_footer(c, width, page_num)
            c.showPage()
            page_num += 1
            y = height - 48
        img = ImageReader(io.BytesIO(png_bytes))
        iw, ih = img.getSize()
        if iw > 0 and ih > 0:
            max_w = width - 72
            max_h = y - 64
            scale = min(max_w / iw, max_h / ih)
            draw_w, draw_h = iw * scale, ih * scale
            c.drawImage(img, 36, y - draw_h, width=draw_w, height=draw_h)

    _draw_footer(c, width, page_num)
    c.save()
    buf.seek(0)
    return buf


def build_pdf(questions: list[str], png_bytes: bytes | None = None) -> io.BytesIO:
    return build_pdf_with_visual(questions, png_bytes=png_bytes)