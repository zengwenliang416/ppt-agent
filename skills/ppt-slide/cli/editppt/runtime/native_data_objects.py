"""Native DrawingML tables and charts with an embedded editable workbook.

All positions originate in the shared scene. This module only serializes those
positions and the original values; it never infers a chart from an image.
"""
import io
import math
import zipfile
from html import escape


CHART_NS = "http://schemas.openxmlformats.org/drawingml/2006/chart"
DRAW_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"


def xml(value):
    return escape(str(value), quote=True)


def emu(inches):
    return round(float(inches) * 914400)


def color(value):
    return str(value).lstrip("#").upper()


def native_frame(idx, item, contents, uri):
    return (f'<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{idx}" name="{xml(item["id"])}"/>'
            '<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>'
            f'<p:xfrm><a:off x="{emu(item["left"])}" y="{emu(item["top"])}"/>'
            f'<a:ext cx="{emu(item["width"])}" cy="{emu(item["height"])}"/></p:xfrm>'
            f'<a:graphic><a:graphicData uri="{uri}">{contents}</a:graphicData></a:graphic></p:graphicFrame>')


def table_xml(idx, item):
    columns, rows = item["column_widths"], item["rows"]
    heights = item["row_heights"]
    if not columns or len(heights) != len(rows) or any(len(row) != len(columns) for row in rows):
        raise ValueError("native-table-dimensions-mismatch")
    font, size = xml(item["font"]), round(item["font_size"] * 100)
    latin_font = xml(item.get("latin_font", item["font"]))
    margin = emu(item["cell_margin"])
    stroke = color(item["stroke"])
    lines = ''.join(f'<a:ln{side} w="12700"><a:solidFill><a:srgbClr val="{stroke}"/></a:solidFill><a:prstDash val="solid"/></a:ln{side}>'
                    for side in ("L", "R", "T", "B"))
    body = []
    for row_index, row in enumerate(rows):
        cells = []
        for value in row:
            paragraphs = ''.join('<a:p><a:pPr/>'
                f'<a:r><a:rPr lang="zh-CN" sz="{size}"><a:solidFill><a:srgbClr val="{color(item["color"])}"/></a:solidFill>'
                f'<a:latin typeface="{latin_font}"/><a:ea typeface="{font}"/><a:cs typeface="{font}"/></a:rPr>'
                f'<a:t>{xml(line)}</a:t></a:r><a:endParaRPr lang="zh-CN" sz="{size}"/></a:p>'
                for line in str(value).split('\n'))
            fill = color(item["header_fill"] if row_index == 0 else item["fill"])
            cells.append('<a:tc><a:txBody><a:bodyPr wrap="square"><a:noAutofit/></a:bodyPr><a:lstStyle/>'
                         f'{paragraphs}</a:txBody><a:tcPr marL="{margin}" marR="{margin}" marT="{margin}" marB="{margin}" anchor="t">'
                         f'{lines}<a:solidFill><a:srgbClr val="{fill}"/></a:solidFill></a:tcPr></a:tc>')
        body.append(f'<a:tr h="{emu(heights[row_index])}">{"".join(cells)}</a:tr>')
    grid = ''.join(f'<a:gridCol w="{emu(width)}"/>' for width in columns)
    return native_frame(idx, item, '<a:tbl><a:tblPr firstRow="0" bandRow="0"/><a:tblGrid>' + grid +
                        '</a:tblGrid>' + ''.join(body) + '</a:tbl>', 'http://schemas.openxmlformats.org/drawingml/2006/table')


def chart_frame_xml(idx, item, rel_id):
    return native_frame(idx, item, f'<c:chart xmlns:c="{CHART_NS}" r:id="{rel_id}"/>', CHART_NS)


def cell_column(number):
    result = ''
    while number:
        number, remainder = divmod(number - 1, 26)
        result = chr(65 + remainder) + result
    return result


def workbook_bytes(chart):
    """A deterministic, standards-based .xlsx makes Edit Data actually usable."""
    columns = [chart["category_axis"].get("title", ""), *[s["name"] for s in chart["series"]]]
    labels = chart["category_axis"]["labels"]
    rows = [columns, *[[label, *[series["values"][i] for series in chart["series"]]] for i, label in enumerate(labels)]]
    sheet_rows = []
    for row_number, row in enumerate(rows, 1):
        cells = []
        for col_number, value in enumerate(row, 1):
            address = f'{cell_column(col_number)}{row_number}'
            if value is None:
                continue
            if type(value) in (int, float):
                if not math.isfinite(value):
                    raise ValueError("native-chart-non-finite-value")
                cells.append(f'<c r="{address}"><v>{value}</v></c>')
            else:
                cells.append(f'<c r="{address}" t="inlineStr"><is><t xml:space="preserve">{xml(value)}</t></is></c>')
        sheet_rows.append(f'<row r="{row_number}">{"".join(cells)}</row>')
    parts = {
        '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        '_rels/.rels': f'<Relationships xmlns="{PACKAGE_REL_NS}"><Relationship Id="rId1" Type="{REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml': f'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="{REL_NS}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels': f'<Relationships xmlns="{PACKAGE_REL_NS}"><Relationship Id="rId1" Type="{REL_NS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        'xl/worksheets/sheet1.xml': '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + ''.join(sheet_rows) + '</sheetData></worksheet>',
    }
    result = io.BytesIO()
    with zipfile.ZipFile(result, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path, contents in parts.items():
            info = zipfile.ZipInfo(path, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + contents)
    return result.getvalue()


def chart_xml(chart):
    kind = chart['type']
    if kind not in ('line', 'bar'):
        raise ValueError('native-chart-type-unsupported')
    labels, series = chart['category_axis']['labels'], chart['series']
    if not labels or not series:
        raise ValueError('native-chart-data-required')
    category_points = ''.join(f'<c:pt idx="{i}"><c:v>{xml(label)}</c:v></c:pt>' for i, label in enumerate(labels))
    serial = []
    for i, data in enumerate(series):
        if len(data['values']) != len(labels):
            raise ValueError('native-chart-series-length-mismatch')
        col = cell_column(i + 2)
        values = []
        for n, value in enumerate(data['values']):
            if value is not None:
                if type(value) not in (int, float) or not math.isfinite(value):
                    raise ValueError('native-chart-non-numeric-value')
                values.append(f'<c:pt idx="{n}"><c:v>{value}</c:v></c:pt>')
        fill = f'<a:solidFill><a:srgbClr val="{color(data["color"])}"/></a:solidFill>'
        style = f'<c:spPr>{fill}<a:ln w="25400">{fill if kind == "line" else "<a:noFill/>"}</a:ln></c:spPr>'
        marker = '<c:marker><c:symbol val="circle"/><c:size val="5"/></c:marker>' if kind == 'line' else ''
        serial.append(f'<c:ser><c:idx val="{i}"/><c:order val="{i}"/>'
                      f'<c:tx><c:strRef><c:f>Data!${col}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>{xml(data["name"])}</c:v></c:pt></c:strCache></c:strRef></c:tx>'
                      f'{style}{marker}<c:cat><c:strRef><c:f>Data!$A$2:$A${len(labels)+1}</c:f><c:strCache><c:ptCount val="{len(labels)}"/>{category_points}</c:strCache></c:strRef></c:cat>'
                      f'<c:val><c:numRef><c:f>Data!${col}$2:${col}${len(labels)+1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="{len(labels)}"/>{"".join(values)}</c:numCache></c:numRef></c:val>'
                      + ('<c:smooth val="0"/>' if kind == 'line' else '') + '</c:ser>')
    body = ('<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + ''.join(serial) +
            '<c:axId val="101"/><c:axId val="102"/></c:lineChart>' if kind == 'line' else
            '<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>' + ''.join(serial) +
            '<c:gapWidth val="75"/><c:overlap val="0"/><c:axId val="101"/><c:axId val="102"/></c:barChart>')
    x, y, w, h = chart['box_px']
    px, py, pw, ph = chart['plot_box_px']
    layout = ('<c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/>'
              f'<c:x val="{(px-x)/w}"/><c:y val="{(py-y)/h}"/><c:w val="{pw/w}"/><c:h val="{ph/h}"/></c:manualLayout></c:layout>')
    font = xml(chart['font'])
    latin_font = xml(chart.get("latin_font", chart["font"]))
    text = (f'<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="{round(chart["font_size"]*100)}">'
            f'<a:solidFill><a:srgbClr val="{color(chart.get("color", "#111111"))}"/></a:solidFill>'
            f'<a:latin typeface="{latin_font}"/><a:ea typeface="{font}"/><a:cs typeface="{font}"/></a:defRPr></a:pPr><a:endParaRPr lang="zh-CN"/></a:p></c:txPr>')
    axis = chart['value_axis']
    ticks = chart['category_axis'].get('tick_indices', list(range(len(labels))))
    skip = chart['category_axis'].get('tick_label_skip', ticks[1] - ticks[0] if len(ticks) > 1 else max(1, len(labels)))
    category = ('<c:catAx><c:axId val="101"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>'
                '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>' + text +
                f'<c:crossAx val="102"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:tickLblSkip val="{skip}"/><c:tickMarkSkip val="{skip}"/></c:catAx>')
    value = (f'<c:valAx><c:axId val="102"/><c:scaling><c:orientation val="minMax"/><c:max val="{axis["max"]}"/><c:min val="{axis["min"]}"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>'
             '<c:majorGridlines/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>' + text +
             f'<c:crossAx val="101"/><c:crosses val="autoZero"/><c:crossBetween val="{"midCat" if kind == "line" else "between"}"/><c:majorUnit val="{axis["major_unit"]}"/></c:valAx>')
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="{CHART_NS}" xmlns:a="{DRAW_NS}" xmlns:r="{REL_NS}"><c:date1904 val="0"/><c:lang val="zh-CN"/>'
            f'<c:chart><c:autoTitleDeleted val="1"/><c:plotArea>{layout}{body}{category}{value}<c:spPr><a:solidFill><a:srgbClr val="{color(chart["fill"])}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>{text}<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>')


def write_chart_parts(archive, charts, start=1):
    for number, chart in enumerate(charts, start):
        archive.writestr(f'ppt/charts/chart{number}.xml', chart_xml(chart))
        archive.writestr(f'ppt/charts/_rels/chart{number}.xml.rels',
                        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{PACKAGE_REL_NS}"><Relationship Id="rId1" Type="{REL_NS}/package" Target="../embeddings/data{number}.xlsx"/></Relationships>')
        archive.writestr(f'ppt/embeddings/data{number}.xlsx', workbook_bytes(chart))
