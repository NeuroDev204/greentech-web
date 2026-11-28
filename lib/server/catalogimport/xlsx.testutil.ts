import ExcelJS from "exceljs";

export const defaultHeaders = ["STT", "Hãng", "Tên sản phẩm", "Công suất (kW)", "Pha", "Loại inverter", "Giá nhập (VNĐ)"];

// Builds an .xlsx on Sheet1. null/undefined leave the cell empty; numbers become numeric cells, strings string cells.
export async function buildXlsx(rows: unknown[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  rows.forEach((row, r) => {
    row.forEach((val, c) => {
      if (val === null || val === undefined) return;
      ws.getCell(r + 1, c + 1).value = val as ExcelJS.CellValue;
    });
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function sampleRow(stt: number, brand: string, name: string, power: unknown, phase: string, itype: string, cost: unknown): unknown[] {
  return [stt, brand, name, power, phase, itype, cost];
}
