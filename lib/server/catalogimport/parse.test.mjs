import { describe, it } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { parse } from "./parse.ts";
import { buildXlsx, defaultHeaders, sampleRow } from "./xlsx.testutil.ts";

function assertRowError(errs, line, col) {
  assert.ok(errs.some((e) => e.line === line && (col === "" || e.column === col)), `expected row error at line ${line} col "${col}", got ${JSON.stringify(errs)}`);
}

describe("catalog import parse", () => {
  it("header errors, reordered headers with whitespace and extra columns", async () => {
    const data = await buildXlsx([
      ["STT", "Hãng", "Tên sản phẩm", "Công suất (kW)", "Loại inverter"],
      [1, "Solis", "S6-5K", 5, "Hybrid"],
    ]);
    await assert.rejects(parse(data), (e) => {
      assert.equal(e.code, "VALIDATION_FAILED");
      assert.equal(e.status, 400);
      assert.ok(e.fields.file.includes("Pha") && e.fields.file.includes("Giá nhập (VNĐ)"), e.fields.file);
      assert.equal(e.message, "Thiếu cột bắt buộc: Pha, Giá nhập (VNĐ)");
      return true;
    });
    const reordered = await buildXlsx([
      [" Giá nhập (VNĐ) ", "Loại inverter", "Pha", "Công suất (kW)", "Tên sản phẩm", "Hãng", "STT", "Ghi chú thêm"],
      [7068600, "Hybrid", "1 pha", 5, "S6-5K", "Solis", 1, "ignored"],
    ]);
    const { rows, errors } = await parse(reordered);
    assert.equal(errors.length, 0);
    assert.equal(rows.length, 1);
  });

  it("parses numbers in Vietnamese and English formats", async () => {
    const data = await buildXlsx([
      defaultHeaders,
      sampleRow(1, "  Solis  ", "  S6-6.5K  ", "6,5", "  1 pha ", " Hybrid ", "7,068,600"),
      sampleRow(2, "Luxpower", "LXP-5K", "6.5", "3 pha", "Hòa lưới", "7.0686E6"),
      sampleRow(3, "Deye", "SUN-10K", 10.25, "3 pha áp thấp", "Off-grid", 0),
      sampleRow(4, "Deye", "SUN-12K", 12, "3 pha áp cao", "Hybrid", "12000000.0"),
      sampleRow(5, "Deye", "SUN-MAX", 15, "3 pha", "Hybrid", "1000000000000"),
      [null, null, null, null, null, null, null],
      sampleRow(6, "Solis", "BadPowerZero", 0, "1 pha", "Hybrid", 5000000),
      sampleRow(7, "Solis", "BadPowerTiny", 0.001, "1 pha", "Hybrid", 5000000),
      sampleRow(8, "Solis", "BadCostEmpty", 5, "1 pha", "Hybrid", ""),
      sampleRow(9, "Solis", "BadCostNeg", 5, "1 pha", "Hybrid", -100),
      sampleRow(10, "Solis", "BadCostFrac", 5, "1 pha", "Hybrid", 5000000.5),
      sampleRow(11, "Solis", "BadCostOverMax", 5, "1 pha", "Hybrid", "1000000000001"),
    ]);
    const { rows, errors, totalRows } = await parse(data);
    assert.equal(rows.length, 5, JSON.stringify(rows));
    assert.equal(totalRows, 11);
    assert.deepEqual([rows[0].brand, rows[0].name, rows[0].phase, rows[0].type], ["Solis", "S6-6.5K", "1 pha", "Hybrid"]);
    assert.deepEqual([rows[0].powerKw, rows[0].costPrice], [6.5, 7068600]);
    assert.deepEqual([rows[1].powerKw, rows[1].costPrice], [6.5, 7068600]);
    assert.deepEqual([rows[2].powerKw, rows[2].costPrice], [10.25, 0]);
    assert.deepEqual([rows[3].powerKw, rows[3].costPrice], [12, 12000000]);
    assert.deepEqual([rows[4].powerKw, rows[4].costPrice], [15, 1000000000000]);
    assertRowError(errors, 8, "Công suất (kW)");
    assertRowError(errors, 9, "Công suất (kW)");
    assertRowError(errors, 10, "Giá nhập (VNĐ)");
    assertRowError(errors, 11, "Giá nhập (VNĐ)");
    assertRowError(errors, 12, "Giá nhập (VNĐ)");
    assertRowError(errors, 13, "Giá nhập (VNĐ)");
    assert.equal(errors.find((e) => e.line === 10).message, "Thiếu giá nhập.");
  });

  it("row errors carry the Excel line", async () => {
    const data = await buildXlsx([
      defaultHeaders,
      sampleRow(1, "Solis", "OK-1", 5, "1 pha", "Hybrid", 5000000),
      ["", "", "", "", "", "", ""],
      sampleRow(2, "", "MissingBrand", 5, "1 pha", "Hybrid", 5000000),
      sampleRow(3, "Solis", "", 5, "", "", 5000000),
    ]);
    const { rows, errors } = await parse(data);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].line, 2);
    assertRowError(errors, 4, "Hãng");
    assertRowError(errors, 5, "Tên sản phẩm");
    assertRowError(errors, 5, "Pha");
    assertRowError(errors, 5, "Loại inverter");
  });

  it("flags duplicate (brand, name) keys in the file, accent- and case-insensitively", async () => {
    const data = await buildXlsx([
      defaultHeaders,
      sampleRow(1, "Solis", "S6-EH1P5K", 5, "1 pha", "Hybrid", 10000000),
      sampleRow(2, "Luxpower", "LXP-5K", 5, "1 pha", "Hybrid", 12000000),
      sampleRow(3, "SOLIS", "s6-eh1p5k", 6, "1 pha", "Hybrid", 11000000),
      sampleRow(4, "Đông Á", "DA-10K", 10, "3 pha", "Hòa lưới", 15000000),
      sampleRow(5, "dong a", "DA-10K", 10, "3 pha", "Hòa lưới", 16000000),
    ]);
    const { rows, errors } = await parse(data);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, "LXP-5K");
    for (const l of [2, 4, 5, 6]) assertRowError(errors, l, "Tên sản phẩm");
    assert.equal(errors.find((e) => e.line === 2).message, "Trùng hãng và tên sản phẩm trong cùng tệp (các dòng: 2, 4).");
    assert.deepEqual(errors.map((e) => e.line), [2, 4, 5, 6]);
  });

  it("optional Mã column", async () => {
    const data = await buildXlsx([
      [...defaultHeaders, "Mã"],
      [...sampleRow(1, "Solis", "Hòa lưới Solis S6-GR1P5K-S", 5, "1 pha", "Hòa lưới", 9460000), " S6-GR1P5K-S "],
      [...sampleRow(2, "Solis", "Hòa lưới Solis S6-GR1P6K-S", 6, "1 pha", "Hòa lưới", 9640000), ""],
    ]);
    const { rows, errors } = await parse(data);
    assert.equal(errors.length, 0);
    assert.equal(rows.length, 2);
    assert.deepEqual([rows[0].hasCode, rows[0].code, rows[1].hasCode, rows[1].code], [true, "S6-GR1P5K-S", false, ""]);
    const none = await parse(await buildXlsx([defaultHeaders, sampleRow(1, "Solis", "X", 5, "1 pha", "Hybrid", 1)]));
    assert.equal(none.rows.length, 1);
    assert.equal(none.rows[0].hasCode, false);
  });

  it("an empty sheet reports every required header missing", async () => {
    await assert.rejects(parse(await buildXlsx([])), (e) => {
      assert.equal(e.message, "Thiếu cột bắt buộc: STT, Hãng, Tên sản phẩm, Công suất (kW), Pha, Loại inverter, Giá nhập (VNĐ)");
      return true;
    });
  });

  it("header must be the first row", async () => {
    const data = await buildXlsx([["Danh sách giá"], defaultHeaders, sampleRow(1, "Solis", "X", 5, "1 pha", "Hybrid", 1)]);
    await assert.rejects(parse(data), (e) => e.code === "VALIDATION_FAILED" && e.message.startsWith("Thiếu cột bắt buộc"));
  });

  it("formula, rich text and hyperlink cells are read as their text", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("S");
    ws.addRow(defaultHeaders);
    const r = ws.addRow([1, { richText: [{ text: "So" }, { text: "lis" }] }, { text: "S6-5K", hyperlink: "http://x" }, { formula: "2+3", result: 5 }, "1 pha", "Hybrid", { formula: "A1", result: 7068600 }]);
    assert.ok(r);
    const { rows, errors } = await parse(Buffer.from(await wb.xlsx.writeBuffer()));
    assert.deepEqual(errors, []);
    assert.deepEqual([rows[0].brand, rows[0].name, rows[0].powerKw, rows[0].costPrice], ["Solis", "S6-5K", 5, 7068600]);
  });

  it("rejects more than 2000 data rows", async () => {
    const rows = [defaultHeaders];
    for (let i = 0; i < 2001; i++) rows.push(sampleRow(i, "B", "N" + i, 5, "1 pha", "Hybrid", 1));
    await assert.rejects(parse(await buildXlsx(rows)), (e) => {
      assert.equal(e.message, "Tệp vượt quá giới hạn 2000 dòng dữ liệu.");
      assert.equal(e.fields.file, "Tối đa 2000 dòng dữ liệu.");
      return true;
    });
  });

  it("non-xlsx bytes give the file error, not a crash", async () => {
    for (const bad of [Buffer.from("hello world"), Buffer.alloc(0), Buffer.from("PK\x03\x04garbage")]) {
      await assert.rejects(parse(bad), (e) => {
        assert.equal(e.code, "VALIDATION_FAILED");
        assert.equal(e.message, "Không đọc được tệp Excel (.xlsx).");
        assert.equal(e.fields.file, "Không đọc được tệp Excel (.xlsx).");
        return true;
      });
    }
  });
});
