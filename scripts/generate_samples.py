"""Generate the DOCX and PDF sample documents (the TXT/CSV samples are plain files).

Usage: python scripts/generate_samples.py   (requires python-docx and reportlab)
"""

from __future__ import annotations

from pathlib import Path

from docx import Document
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / "sample_docs"

ROADMAP = [
    ("Product roadmap 2027", None),
    ("Q1: Dispatch visibility", "Launch live shipment tracking for dispatch supervisors. The first release covers real-time location updates every 5 minutes and alerts when a route deviates by more than 10 kilometres."),
    ("Q2: Customer portal", "Customers can view proof-of-delivery documents and download temperature history reports. Portal access uses single sign-on and role-based permissions for each client account."),
    ("Q3: Automated slotting", "The warehouse slotting engine recommends shelf locations from order velocity. Pilot sites are Doha Central and Mesaieed, with a target reduction of 15 percent in picker travel distance."),
    ("Risks and dependencies", "Telematics hardware must be installed in 120 vehicles before the Q1 launch. The customer portal depends on the identity provider upgrade scheduled for the first half of the year."),
]

SHIPPING = [
    ("Shipping guidelines for international orders",
     "International shipments require a commercial invoice, a packing list and an export declaration. Hazardous goods need a separate declaration signed by a certified packer."),
    ("Customs documentation",
     "Commercial invoices must list the harmonised tariff code for every item. Shipments valued above 5,000 US dollars require an additional certificate of origin issued by the chamber of commerce."),
    ("Delivery windows",
     "Standard international deliveries are scheduled within 5 to 7 business days. Express shipments are guaranteed within 48 hours for destinations within the Gulf Cooperation Council region."),
]


def build_docx(path: Path) -> None:
    document = Document()
    for heading, body in ROADMAP:
        if body is None:
            document.add_heading(heading, level=0)
        else:
            document.add_heading(heading, level=1)
            document.add_paragraph(body)
    document.save(str(path))


def build_pdf(path: Path) -> None:
    styles = getSampleStyleSheet()
    story = []
    for index, (heading, body) in enumerate(SHIPPING):
        story.append(Paragraph(heading, styles["Heading2"]))
        story.append(Spacer(1, 8))
        story.append(Paragraph(body, styles["BodyText"]))
        story.append(Spacer(1, 16))
        if index == 1:
            story.append(PageBreak())
    SimpleDocTemplate(str(path), pagesize=A4).build(story)


if __name__ == "__main__":
    SAMPLES.mkdir(parents=True, exist_ok=True)
    build_docx(SAMPLES / "product_roadmap_2027.docx")
    build_pdf(SAMPLES / "international_shipping_guide.pdf")
    print("Generated sample DOCX and PDF files in", SAMPLES)
