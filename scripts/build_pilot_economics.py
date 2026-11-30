"""Сборка модели экономики пилота «Ресепшн 24/7».

Все числа в жёлтых ячейках — гипотезы, их надо заменить после двух недель пилота.
Формулы не пересчитываются openpyxl: после сборки вызывается office_recalculate.
"""

import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.formatting.rule import ColorScaleRule

TEAL = "0F766E"
DARK = "0B3B36"
LIGHT = "E6F4F1"
INPUT = "FFF2CC"
ZEBRA = "F7FBFA"
LINE = "D9E2E0"

THIN = Side(style="thin", color=LINE)
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
MONEY = '"$"#,##0'
MONEY2 = '"$"#,##0.00'
MONEY4 = '"$"#,##0.0000'
PCT = "0%"
NUM = "#,##0"
NUM1 = "#,##0.0"
NUM2 = "#,##0.00"


def title(ws, text, span="A1:F1", size=15):
    ws.merge_cells(span)
    cell = ws[span.split(":")[0]]
    cell.value = text
    cell.font = Font(size=size, bold=True, color=DARK)
    cell.alignment = Alignment(vertical="center")
    ws.row_dimensions[cell.row].height = 28


def subtitle(ws, row, text, span="A{r}:F{r}"):
    ws.merge_cells(span.format(r=row))
    cell = ws.cell(row=row, column=1, value=text)
    cell.font = Font(size=10, italic=True, color="5B6B67")
    cell.alignment = Alignment(wrap_text=True, vertical="top")
    ws.row_dimensions[row].height = 32


def header(ws, row, values, fill=TEAL):
    for index, value in enumerate(values, start=1):
        cell = ws.cell(row=row, column=index, value=value)
        cell.font = Font(bold=True, color="FFFFFF", size=10)
        cell.fill = PatternFill("solid", fgColor=fill)
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
    ws.row_dimensions[row].height = 30


def widths(ws, mapping):
    for column, width in mapping.items():
        ws.column_dimensions[column].width = width


def note(ws, row, text, span=("A", "F")):
    ws.merge_cells(f"{span[0]}{row}:{span[1]}{row}")
    cell = ws.cell(row=row, column=1, value=text)
    cell.font = Font(size=9, color="5B6B67")
    cell.alignment = Alignment(wrap_text=True, vertical="top")
    ws.row_dimensions[row].height = 44


def build_formula(template, sheet_col, assumption_col):
    """sN -> ячейка этого же листа в колонке сценария, aN -> 'Допущения'!<scenario>N."""
    text = re.sub(r"s(\d+)", lambda m: f"{sheet_col}{m.group(1)}", template)
    text = re.sub(r"a(\d+)", lambda m: f"'Допущения'!{assumption_col}{m.group(1)}", text)
    return "=" + text


workbook = Workbook()

# ---------------------------------------------------------------- README
ws = workbook.active
ws.title = "README"
ws.sheet_view.showGridLines = False
widths(ws, {"A": 3, "B": 30, "C": 95})
title(ws, "Экономика пилота «Ресепшн 24/7»", "A1:C1", size=18)
subtitle(ws, 2, "Модель для одной клиники и для студии. Дата: 19.11.2026. Валюта: USD.", "A2:C2")

rows = [
    ("Зачем", "Понять, при каких числах пилот выгоден клинике и нам, и сколько броней нужно для окупаемости подписки."),
    ("Как пользоваться", "Меняйте только жёлтые ячейки на листе «Допущения». Остальные листы пересчитываются формулами."),
    ("Три сценария", "Конс. — клиника с малой загрузкой; База — пилот на 300 диалогов; Опт. — загруженная клиника или сеть."),
    ("Лист «Клиника»", "Что получает клиника: дополнительные записи, выручку, валовую прибыль, ROI и окупаемость."),
    ("Лист «Студия»", "Что получаем мы: выручка, себестоимость, маржа, CAC payback, LTV, число клиентов до покрытия fixed cost."),
    ("Лист «Тарифы»", "Сравнение трёх моделей монетизации при базовом сценарии."),
    ("Лист «Чувствительность»", "Чистый месячный эффект клиники в зависимости от числа диалогов и среднего чека."),
    ("Допущения", "Все числа — гипотезы, кроме цены токенов: она из lib/agents/pricing.ts (2026-11). Заменить после пилота."),
    ("Ограничение", "Модель не учитывает налоги, стоимость разработки и сезонность. Это инструмент переговоров, а не бухгалтерия."),
]
row = 4
for name, text in rows:
    ws.cell(row=row, column=2, value=name).font = Font(bold=True, size=10, color=DARK)
    cell = ws.cell(row=row, column=3, value=text)
    cell.font = Font(size=10)
    cell.alignment = Alignment(wrap_text=True, vertical="top")
    ws.row_dimensions[row].height = 34
    row += 1

ws.cell(row=15, column=2, value="Легенда").font = Font(bold=True, size=10, color=DARK)
legend = [("Жёлтая ячейка", INPUT, "Ввод: допущение или цена"), ("Белая ячейка", "FFFFFF", "Формула: не редактировать")]
row = 16
for name, color, text in legend:
    cell = ws.cell(row=row, column=2, value=name)
    cell.fill = PatternFill("solid", fgColor=color)
    cell.border = BORDER
    cell.font = Font(size=10)
    ws.cell(row=row, column=3, value=text).font = Font(size=10)
    row += 1

# ---------------------------------------------------------------- Допущения
ws = workbook.create_sheet("Допущения")
ws.sheet_view.showGridLines = False
widths(ws, {"A": 3, "B": 46, "C": 14, "D": 14, "E": 14, "F": 11, "G": 50})
title(ws, "Допущения: меняются только жёлтые ячейки", "A1:G1")
subtitle(ws, 2, "Конс. / База / Опт. — три сценария: колонки C, D, E. Формулы используют колонку своего сценария.", "A2:G2")
header(ws, 4, ["", "Параметр", "Конс.", "База", "Опт.", "Ед.", "Источник / комментарий"])

ASSUMPTIONS = [
    ("Диалогов в месяц", 150, 300, 600, "шт/мес", NUM, "Гипотеза: 5–10 обращений в день"),
    ("Доля обращений вне рабочих часов", 0.25, 0.30, 0.35, "%", PCT, "Гипотеза; проверить по логам виджета"),
    ("Доля диалогов с намерением записаться", 0.20, 0.25, 0.30, "%", PCT, "Гипотеза"),
    ("Конверсия намерения в подтверждённую запись", 0.35, 0.45, 0.55, "%", PCT, "Гипотеза; сравнить с ручной записью"),
    ("Доля записей, потерянных без агента", 0.50, 0.60, 0.70, "%", PCT, "После-часовые + занятая линия"),
    ("Средний чек клиники", 40, 60, 90, "$", MONEY, "Стоматология Тбилиси, гипотеза"),
    ("Валовая маржа клиники", 0.55, 0.60, 0.65, "%", PCT, "Гипотеза"),
    ("Неявки до агента", 0.20, 0.18, 0.15, "%", PCT, "Гипотеза"),
    ("Неявки после агента (напоминания)", 0.15, 0.12, 0.08, "%", PCT, "Гипотеза; эффект напоминаний"),
    ("Цена агента", 299, 299, 299, "$/мес", MONEY, "Предложение для вертикали"),
    ("Setup (разово)", 500, 500, 0, "$", MONEY, "Пилот может быть бесплатным"),
    ("Стоимость одного диалога (LLM)", 0.004, 0.004, 0.004, "$", MONEY4, "Аудит, 4.3: ≈$0.004 при 9 ходах"),
    ("Инфраструктура на клиента", 12, 10, 8, "$/мес", MONEY, "Доля Render + Supabase"),
    ("Часы поддержки в месяц", 2, 1.5, 1, "ч/мес", NUM1, "Онбординг и разбор эскалаций"),
    ("Ставка часа", 25, 20, 15, "$/ч", MONEY2, "Внутренняя стоимость"),
    ("Комиссия платежей", 0.03, 0.03, 0.03, "%", PCT, "Эквайринг"),
    ("CAC", 200, 150, 100, "$", MONEY, "Своими силами: время + данные"),
    ("Churn", 0.08, 0.05, 0.03, "%/мес", PCT, "Гипотеза для SMB"),
    ("Fixed cost продукта", 3000, 3000, 3000, "$/мес", MONEY, "0,5 FTE + инфраструктура"),
    ("Целевой MRR", 15000, 15000, 15000, "$/мес", MONEY, "Цель квартала"),
]

first_row = 5
for offset, (name, cons, base, opt, unit, fmt, source) in enumerate(ASSUMPTIONS):
    row = first_row + offset
    ws.cell(row=row, column=2, value=name).font = Font(size=10)
    for column, value in ((3, cons), (4, base), (5, opt)):
        cell = ws.cell(row=row, column=column, value=value)
        cell.fill = PatternFill("solid", fgColor=INPUT)
        cell.number_format = fmt
    ws.cell(row=row, column=6, value=unit).font = Font(size=9, color="5B6B67")
    ws.cell(row=row, column=7, value=source).font = Font(size=9, color="5B6B67")
    for column in range(2, 8):
        ws.cell(row=row, column=column).border = BORDER
    if offset % 2 == 1:
        for column in (2, 6, 7):
            ws.cell(row=row, column=column).fill = PatternFill("solid", fgColor=ZEBRA)

note(ws, first_row + len(ASSUMPTIONS) + 1,
     "Жёлтые ячейки — вход. «%» хранятся как доли (0,25 = 25%). "
     "Цена токенов — из lib/agents/pricing.ts; остальное — гипотезы до пилота.")

ws.freeze_panes = "B5"

# ---------------------------------------------------------------- Клиника
ws = workbook.create_sheet("Клиника")
ws.sheet_view.showGridLines = False
widths(ws, {"A": 3, "B": 54, "C": 16, "D": 16, "E": 16})
title(ws, "Что получает клиника", "A1:E1")
subtitle(ws, 2, "Дополнительные записи и деньги, которые без агента были бы потеряны. Формулы — не редактировать.", "A2:E2")
header(ws, 4, ["", "Показатель", "Конс.", "База", "Опт."])

SCENARIOS = [("C", "C"), ("D", "D"), ("E", "E")]

CLINIC = [
    ("Записей через агента, шт/мес", "a5*a7*a8", NUM1),
    ("Из них инкрементальных (потерянных без агента), шт", "s5*a9", NUM1),
    ("Дополнительных посещений с учётом неявок, шт", "s6*(1-a13)", NUM1),
    ("Дополнительная выручка, $/мес", "s7*a10", MONEY),
    ("Дополнительная валовая прибыль, $/мес", "s8*a11", MONEY),
    ("Стоимость агента, $/мес", "a14", MONEY),
    ("Чистый эффект, $/мес", "s9-s10", MONEY),
    ("ROI подписки, %", "s11/s10", PCT),
    ("Эффект на неявки, $/мес (сохранённая выручка)", "s5*(a12-a13)*a10", MONEY),
    ("Совокупный месячный эффект, $/мес", "s11+s13", MONEY),
    ("Совокупная выгода за 12 мес, $", "12*(s9+s13)", MONEY),
    ("Совокупная стоимость за 12 мес, $", "12*a14+a15", MONEY),
    ("ROI за 12 мес, %", "(s15-s16)/s16", PCT),
    ("Окупаемость, мес", "IFERROR(s16/(s15/12),0)", NUM1),
    ("Дополнительная выручка за 12 мес, $", "12*s8", MONEY),
]

row = 5
for name, template, fmt in CLINIC:
    ws.cell(row=row, column=2, value=name).font = Font(size=10)
    for sheet_col, assumption_col in SCENARIOS:
        cell = ws[f"{sheet_col}{row}"]
        cell.value = build_formula(template, sheet_col, assumption_col)
        cell.number_format = fmt
        cell.border = BORDER
    ws.cell(row=row, column=2).border = BORDER
    row += 1

note(ws, row + 1, "«Эффект на неявки» — сохранённая выручка клиники, не прибыль. "
                  "Окупаемость считается по совокупному месячному эффекту и включает setup.")

# ---------------------------------------------------------------- Студия
ws = workbook.create_sheet("Студия")
ws.sheet_view.showGridLines = False
widths(ws, {"A": 3, "B": 54, "C": 16, "D": 16, "E": 16})
title(ws, "Что получает студия", "A1:E1")
subtitle(ws, 2, "Юнит-экономика одного клиента на подписке. Формулы — не редактировать.", "A2:E2")
header(ws, 4, ["", "Показатель", "Конс.", "База", "Опт."])

STUDIO = [
    ("Выручка подписки, $/мес", "a14", MONEY),
    ("Стоимость LLM, $/мес", "a5*a16", MONEY2),
    ("Инфраструктура, $/мес", "a17", MONEY),
    ("Поддержка, $/мес", "a18*a19", MONEY),
    ("Комиссия платежей, $/мес", "s5*a20", MONEY2),
    ("Себестоимость, $/мес", "SUM(s6:s9)", MONEY2),
    ("Валовая прибыль, $/мес", "s5-s10", MONEY2),
    ("Маржа, %", "s11/s5", PCT),
    ("CAC payback, мес", "IFERROR(a21/s11,0)", NUM1),
    ("LTV, $", "IFERROR(s11/a22,0)", MONEY),
    ("LTV / CAC", "IFERROR(s14/a21,0)", NUM1),
    ("Клиентов для покрытия fixed cost", "IFERROR(a23/s11,0)", NUM1),
    ("Клиентов для целевого MRR", "IFERROR(a24/a14,0)", NUM1),
    ("Выручка с клиента за 12 мес, $", "s5*12", MONEY),
]

row = 5
for name, template, fmt in STUDIO:
    ws.cell(row=row, column=2, value=name).font = Font(size=10)
    for sheet_col, assumption_col in SCENARIOS:
        cell = ws[f"{sheet_col}{row}"]
        cell.value = build_formula(template, sheet_col, assumption_col)
        cell.number_format = fmt
        cell.border = BORDER
    ws.cell(row=row, column=2).border = BORDER
    row += 1

note(ws, row + 1, "CAC payback — сколько месяцев валовая прибыль возвращает стоимость привлечения. "
                  "LTV — при текущем churn, без дисконтирования.")

# ---------------------------------------------------------------- Тарифы
ws = workbook.create_sheet("Тарифы")
ws.sheet_view.showGridLines = False
widths(ws, {"A": 3, "B": 34, "C": 26, "D": 14, "E": 14, "F": 15, "G": 11, "H": 19})
title(ws, "Три модели монетизации при базовом сценарии", "A1:H1")
subtitle(ws, 2, "Одна и та же клиника, три способа брать деньги. Сравнение по выручке и марже студии.", "A2:H2")

ws["B4"] = "Подтверждённых броней в месяц"
ws["B4"].font = Font(bold=True, size=10)
ws["C4"] = "='Клиника'!D5*(1-'Допущения'!D13)"
ws["C4"].number_format = NUM1
ws["C4"].font = Font(bold=True, size=10)
ws["C4"].border = BORDER

header(ws, 6, ["", "Модель", "Как считается", "Выручка/мес", "Себест./мес", "Вал. прибыль", "Маржа", "Цена клиента за бронь"])

PRICING = [
    ("A. Фикс $299", "299 фиксированно", "='Допущения'!D14", "='Студия'!D10"),
    ("B. Гибрид $149 + $4/бронь", "149 + 4 × брони",
     "=149+4*$C$4", "='Студия'!D6+'Студия'!D7+'Студия'!D8+D8*'Допущения'!D20"),
    ("C. Только $5/бронь", "5 × брони",
     "=5*$C$4", "='Студия'!D6+'Студия'!D7+'Студия'!D8+D9*'Допущения'!D20"),
]
row = 7
for name, how, revenue, cost in PRICING:
    ws.cell(row=row, column=2, value=name).font = Font(size=10, bold=True)
    ws.cell(row=row, column=3, value=how).font = Font(size=9, color="5B6B67")
    ws.cell(row=row, column=4, value=revenue).number_format = MONEY2
    ws.cell(row=row, column=5, value=cost).number_format = MONEY2
    ws.cell(row=row, column=6, value=f"=D{row}-E{row}").number_format = MONEY2
    ws.cell(row=row, column=7, value=f"=IFERROR(F{row}/D{row},0)").number_format = PCT
    ws.cell(row=row, column=8, value=f"=IFERROR(D{row}/$C$4,0)").number_format = MONEY2
    for column in range(2, 9):
        ws.cell(row=row, column=column).border = BORDER
    row += 1

ws["B11"] = "Вывод"
ws["B11"].font = Font(bold=True, size=11, color=DARK)
ws.merge_cells("B12:H12")
ws["B12"] = ("Фикс выгоднее студии при высокой загрузке клиники, per-booking — при низкой. "
             "Гибрид снижает барьер и оставляет апсайд. Проверять на пилоте, а не спорить.")
ws["B12"].alignment = Alignment(wrap_text=True, vertical="top")
ws["B12"].font = Font(size=10)
ws.row_dimensions[12].height = 34

# ---------------------------------------------------------------- Чувствительность
ws = workbook.create_sheet("Чувствительность")
ws.sheet_view.showGridLines = False
widths(ws, {"A": 20, "B": 14, "C": 14, "D": 14, "E": 14, "F": 14})
title(ws, "Чистый эффект клиники: диалоги × средний чек", "A1:F1")
subtitle(ws, 2, "Месячная валовая прибыль от дополнительных записей минус подписка $299. "
                "Без учёта setup. Доли — с листа «Допущения», колонка «База».", "A2:F2")

ws["A4"] = "Диалогов в месяц ↓ / средний чек, $ →"
ws["A4"].font = Font(bold=True, size=10)
ws["A4"].alignment = Alignment(vertical="center")
ws.merge_cells("A4:F4")

tickets = [40, 60, 80, 100, 120]
for index, ticket in enumerate(tickets):
    cell = ws.cell(row=6, column=2 + index, value=ticket)
    cell.number_format = MONEY
    cell.font = Font(bold=True, color=DARK)
    cell.alignment = Alignment(horizontal="center")
    cell.fill = PatternFill("solid", fgColor=LIGHT)
    cell.border = BORDER

for index, dialogs in enumerate([100, 200, 300, 400, 500, 600]):
    row = 7 + index
    cell = ws.cell(row=row, column=1, value=dialogs)
    cell.number_format = NUM
    cell.font = Font(bold=True)
    cell.fill = PatternFill("solid", fgColor=LIGHT)
    cell.border = BORDER
    for t_index in range(len(tickets)):
        column_letter = get_column_letter(2 + t_index)
        formula = (
            f"=$A{row}*'Допущения'!$D$7*'Допущения'!$D$8*'Допущения'!$D$9"
            f"*(1-'Допущения'!$D$13)*{column_letter}$6*'Допущения'!$D$11-'Допущения'!$D$14"
        )
        cell = ws.cell(row=row, column=2 + t_index, value=formula)
        cell.number_format = MONEY
        cell.border = BORDER

last_row = 7 + 5
ws.conditional_formatting.add(
    f"B7:F{last_row}",
    ColorScaleRule(start_type="min", start_color="F8696B",
                   mid_type="num", mid_value=0, mid_color="FFEB84",
                   end_type="max", end_color="63BE7B"),
)

ws["A13"] = "Сколько броней нужно, чтобы подписка окупилась"
ws["A13"].font = Font(bold=True, size=11, color=DARK)
ws.merge_cells("A13:F13")

rows = [
    ("Цена подписки, $/мес", "='Допущения'!D14", MONEY),
    ("Валовая прибыль с одной брони, $ (чек $60, маржа 60%, неявки 12%)",
     "=60*'Допущения'!D11*(1-'Допущения'!D13)", MONEY2),
    ("Броней в месяц для окупаемости подписки", "=F14/F15", NUM1),
    ("Подтверждённых броней при 300 диалогах", "='Клиника'!D5*(1-'Допущения'!D13)", NUM1),
    ("Запас прочности, раз", "=IFERROR(F17/F16,0)", NUM1),
]
row = 14
for label, formula, fmt in rows:
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=5)
    ws.cell(row=row, column=1, value=label).font = Font(size=10)
    ws.cell(row=row, column=1).alignment = Alignment(vertical="center")
    cell = ws.cell(row=row, column=6, value=formula)
    cell.number_format = fmt
    cell.border = BORDER
    cell.font = Font(bold=True)
    row += 1

note(ws, 20, "Зелёная зона — клинике выгодно. Красная — подписка дороже эффекта: "
             "такому клиенту нужен другой тариф или больше диалогов.")

# ---------------------------------------------------------------- оформление
for sheet in workbook.worksheets:
    sheet.sheet_properties.tabColor = TEAL if sheet.title != "README" else "94A3A0"
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.fitToWidth = 1
    sheet.sheet_properties.pageSetUpPr.fitToPage = True

workbook.save("reports/PILOT_ECONOMICS_2026-11-19d.xlsx")
print("saved reports/PILOT_ECONOMICS_2026-11-19d.xlsx")
