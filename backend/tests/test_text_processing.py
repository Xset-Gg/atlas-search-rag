from __future__ import annotations

from pathlib import Path

import pytest

from app.text_processing import (
    ParseError,
    Section,
    analyze,
    chunk_sections,
    clean_text,
    parse_file,
    split_sentences,
    stem,
)


def test_clean_text_rejoins_hyphenated_line_breaks_and_collapses_whitespace():
    raw = "The inven-\ntory   levels\x00 are\r\n\r\n\r\n\r\nhigh."
    cleaned = clean_text(raw)
    assert "inventory" in cleaned
    assert "\x00" not in cleaned
    assert "\n\n\n" not in cleaned
    assert "levels are" in cleaned


def test_clean_text_keeps_headings_and_table_rows_but_joins_pdf_wraps():
    wrapped = "Express shipments are\nguaranteed within 48 hours.\nAnnual leave\nFull-time staff get 25 days."
    cleaned = clean_text(wrapped)
    assert "Express shipments are guaranteed within 48 hours." in cleaned
    assert "Annual leave\nFull-time staff" in cleaned
    rows = clean_text("Row 1: sku: A1; qty: 4\nRow 2: sku: B2; qty: 9")
    assert rows.count("\n") == 1


def test_analyze_drops_stopwords_and_stems_consistently():
    assert analyze("What is the capital of France?") == ["capital", "france"]
    assert stem("processing") == stem("process") == "process"
    assert stem("databases") == stem("database") == "database"
    # Plural/singular forms must match so queries and documents line up.
    assert analyze("Refund policies") == analyze("refund policy")


def test_chunks_respect_budget_overlap_and_preserve_pages():
    sentences = [f"Sentence number {i} describes warehouse procedure step {i} in detail." for i in range(40)]
    sections = [Section(text=" ".join(sentences[:20]), page=1), Section(text=" ".join(sentences[20:]), page=2)]
    chunks = chunk_sections(sections, max_words=60, overlap_words=12)

    assert len(chunks) > 3
    assert all(chunk.word_count <= 60 for chunk in chunks)
    assert [chunk.chunk_index for chunk in chunks] == list(range(len(chunks)))
    assert {chunk.page for chunk in chunks} == {1, 2}
    # Consecutive chunks on the same page share overlapping sentences (the overlap window).
    first, second = chunks[0], chunks[1]
    assert set(split_sentences(first.text)) & set(split_sentences(second.text))


def test_chunking_splits_overlong_sentences():
    giant = " ".join(f"word{i}" for i in range(500))
    chunks = chunk_sections([Section(text=giant)], max_words=100, overlap_words=0)
    assert len(chunks) == 5
    assert all(chunk.word_count <= 100 for chunk in chunks)


def test_invalid_chunk_parameters_are_rejected():
    with pytest.raises(ValueError):
        chunk_sections([Section(text="a b c")], max_words=10, overlap_words=10)


def test_parse_csv_turns_rows_into_labelled_records(tmp_path: Path):
    path = tmp_path / "stock.csv"
    path.write_text("sku,name,qty\nA1,Pallet jack,4\nB2,,9\n", encoding="utf-8")
    sections = parse_file(path, "csv")
    assert len(sections) == 1
    assert "Row 1: sku: A1; name: Pallet jack; qty: 4" in sections[0].text
    assert "Row 2: sku: B2; qty: 9" in sections[0].text


def test_parse_txt_handles_utf8_bom_and_arabic(tmp_path: Path):
    path = tmp_path / "note.txt"
    path.write_bytes("﻿مرحبا بالعالم. Hello world.".encode("utf-8"))
    sections = parse_file(path, "txt")
    assert sections[0].text.startswith("مرحبا")


def test_empty_text_file_yields_no_sections(tmp_path: Path):
    path = tmp_path / "empty.txt"
    path.write_text("   \n\n  ", encoding="utf-8")
    assert parse_file(path, "txt") == []


def test_missing_file_raises_parse_error(tmp_path: Path):
    with pytest.raises(ParseError):
        parse_file(tmp_path / "missing.txt", "txt")


def test_sample_pdf_and_docx_parse_with_expected_content():
    from conftest import SAMPLE_DIR

    pdf_sections = parse_file(SAMPLE_DIR / "international_shipping_guide.pdf", "pdf")
    assert any(section.page == 2 for section in pdf_sections)
    assert "commercial invoice" in " ".join(section.text for section in pdf_sections).lower()

    docx_sections = parse_file(SAMPLE_DIR / "product_roadmap_2027.docx", "docx")
    assert "Automated slotting" in docx_sections[0].text
