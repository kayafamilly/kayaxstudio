"""Convert tabular documents without executing formulas."""

import csv
import json
import math
from datetime import date, datetime, time
from pathlib import Path
from xml.etree import ElementTree as xml

from defusedxml.ElementTree import parse as safe_xml
from openpyxl import Workbook, load_workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.utils import get_column_letter

from documents import ToolError, report

MAX_CELLS = 2_000_000


def preview_rows(rows):
    return [[str(value)[:120] if value is not None else "" for value in row[:8]] for row in rows[:9]]


def scalar(value):
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, float) and not math.isfinite(value):
        raise ToolError("FILE_DATA_SHAPE")
    if value is None or isinstance(value, (str, bool, int, float)):
        return value
    raise ToolError("FILE_DATA_SHAPE")


def read_csv(path, delimiter):
    with path.open("rb") as stream:
        bom = stream.read(2)
    encodings = ("utf-16",) if bom in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig", "cp1252")
    for encoding in encodings:
        try:
            with path.open(encoding=encoding, newline="") as stream:
                detected = delimiter
                if not detected:
                    sample = stream.read(8192)
                    stream.seek(0)
                    try:
                        detected = csv.Sniffer().sniff(sample, delimiters=",;\t").delimiter
                    except csv.Error:
                        detected = ","
                rows = []
                width = 0
                for row in csv.reader(stream, delimiter=detected):
                    width = max(width, len(row))
                    if width > 16_384 or max(1, width) * (len(rows) + 1) > MAX_CELLS:
                        raise ToolError("FILE_DATA_TOO_LARGE")
                    if any("\0" in cell for cell in row):
                        raise ToolError("FILE_DATA_SHAPE")
                    rows.append(row)
                return rows
        except UnicodeDecodeError:
            continue
        except csv.Error as error:
            raise ToolError("FILE_DATA_SHAPE") from error
    raise ToolError("FILE_DATA_SHAPE")


def load_rows(path, options):
    extension = path.suffix.lower()
    warnings = []
    if extension == ".xlsx":
        values = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        formulas = load_workbook(path, read_only=True, data_only=False, keep_links=False)
        try:
            name = options.get("sheet", values.sheetnames[0])
            if name not in values.sheetnames:
                raise ToolError("FILE_SHEET_MISSING")
            if len(values.sheetnames) > 1:
                warnings.append("FILE_ONE_SHEET")
            sheet = values[name]
            if sheet.max_row and sheet.max_column and sheet.max_row * sheet.max_column > MAX_CELLS:
                raise ToolError("FILE_DATA_TOO_LARGE")
            rows = list(sheet.values)
            if any(cell.data_type == "f" for row in formulas[name].iter_rows() for cell in row):
                warnings.append("FILE_FORMULA_VALUES")
        finally:
            values.close()
            formulas.close()
    elif extension == ".csv":
        rows = read_csv(path, options.get("delimiter"))
    elif extension == ".json":
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        if isinstance(data, dict):
            data = [data]
        if not isinstance(data, list) or not all(isinstance(row, dict) for row in data):
            raise ToolError("FILE_DATA_SHAPE")
        headers = list(dict.fromkeys(key for row in data for key in row))
        rows = [headers, *([row.get(key) for key in headers] for row in data)]
    elif extension == ".xml":
        root = safe_xml(path).getroot()
        items = list(root)
        if not items or len({item.tag for item in items}) != 1:
            raise ToolError("FILE_DATA_SHAPE")
        records = []
        for item in items:
            keys = [child.get("name") if child.tag == "field" and child.get("name") else child.tag for child in item]
            if len(keys) != len(set(keys)) or any(len(child) for child in item):
                raise ToolError("FILE_DATA_SHAPE")
            records.append(dict(zip(keys, (child.text for child in item))))
        headers = list(dict.fromkeys(key for record in records for key in record))
        rows = [headers, *([record.get(key) for key in headers] for record in records)]
    else:
        raise ToolError("FILE_DATA_SHAPE")
    width = max(map(len, rows), default=0)
    if not rows or not width:
        raise ToolError("FILE_DATA_SHAPE")
    if width * len(rows) > MAX_CELLS or width > 16_384:
        raise ToolError("FILE_DATA_TOO_LARGE")
    return [[scalar(value) for value in row] + [None] * (width - len(row)) for row in rows], warnings


def unique_headers(row):
    result = []
    used = set()
    for index, raw in enumerate(row, 1):
        base = str(raw).strip() if raw is not None else ""
        name = base or f"Column {index}"
        suffix = 2
        while name in used:
            name = f"{base or 'Column ' + str(index)} ({suffix})"
            suffix += 1
        used.add(name)
        result.append(name)
    return result


def write_sheets(path, sheets):
    workbook = Workbook(write_only=True)
    for title, rows in sheets:
        sheet = workbook.create_sheet(title)
        sheet.freeze_panes = "A2"
        for index, heading in enumerate(rows[0], 1):
            sheet.column_dimensions[get_column_letter(index)].width = max(14, min(48, len(str(heading)) + 4))
        for row in rows:
            cells = []
            for value in row:
                cell = WriteOnlyCell(sheet, value=scalar(value))
                if isinstance(value, str):
                    cell.data_type = "s"
                cells.append(cell)
            sheet.append(cells)
    workbook.save(path)
    check = load_workbook(path, read_only=True, data_only=True)
    try:
        for title, rows in sheets:
            header = tuple(scalar(value) if value != "" else None for value in rows[0])
            if next(check[title].values, None) != header:
                raise ToolError("FILE_VERIFY_FAILED")
    finally:
        check.close()


def write_xlsx(path, rows, title="Données"):
    write_sheets(path, [(title, rows)])


def convert_data(source, options, folder):
    path, name = source
    rows, warnings = load_rows(path, options)
    target = options["format"]
    destination = folder / f"result.{target}"
    if target == "xlsx":
        write_xlsx(destination, rows)
    elif target == "csv":
        with destination.open("w", encoding="utf-8-sig", newline="") as stream:
            # Keep literal text inert if the CSV is opened in a spreadsheet.
            safe = lambda value: "'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value
            csv.writer(stream, delimiter=options.get("delimiter", ",")).writerows([safe(value) for value in row] for row in rows)
    else:
        headers = unique_headers(rows[0])
        if list(rows[0]) != headers:
            warnings.append("FILE_HEADERS_NORMALIZED")
        if target == "json":
            records = [dict(zip(headers, row)) for row in rows[1:]]
            destination.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
            if json.loads(destination.read_text(encoding="utf-8")) != records:
                raise ToolError("FILE_VERIFY_FAILED")
        else:
            root = xml.Element("rows")
            for row in rows[1:]:
                element = xml.SubElement(root, "row")
                for header, value in zip(headers, row):
                    xml.SubElement(element, "field", {"name": header}).text = "" if value is None else str(value)
            xml.indent(root)
            xml.ElementTree(root).write(destination, encoding="utf-8", xml_declaration=True)
            if len(safe_xml(destination).getroot()) != len(rows) - 1:
                raise ToolError("FILE_VERIFY_FAILED")
    return [report(destination, f"{Path(name).stem}.{target}", warnings, rows=len(rows) - 1,
                   columns=len(rows[0]), table=preview_rows(rows))]
