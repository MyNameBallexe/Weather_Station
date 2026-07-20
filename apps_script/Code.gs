// Google Apps Script for the Weather Station project
// Provides:
//  - doPost: accepts JSON {temperature, humidity, pm1_0, pm2_5, pm10} and appends to Sheet
//  - doGet: returns the latest row as JSON for the website to consume

const SHEET_NAME = 'Form Responses 1';

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
  }
  // Ensure headers exist
  const headers = ['timestamp', 'temperature', 'humidity', 'pm1_0', 'pm2_5', 'pm10'];
  const range = sh.getRange(1, 1, 1, headers.length);
  const values = range.getValues()[0];
  let need = false;
  for (let i = 0; i < headers.length; i++) {
    if (values[i] !== headers[i]) { need = true; break; }
  }
  if (need) {
    range.setValues([headers]);
  }
  return sh;
}

function jsonResponse_(obj, status) {
  const out = ContentService.createTextOutput(JSON.stringify(obj));
  out.setMimeType(ContentService.MimeType.JSON);
  if (typeof out.setStatusCode === 'function' && status) {
    out.setStatusCode(status);
  }
  return out;
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ error: 'No post body' }, 400);
    }
    const body = e.postData.contents;
    const data = JSON.parse(body);

    const toNum = v => {
      if (v === null || v === undefined) return '';
      const n = typeof v === 'string' ? parseFloat(v) : Number(v);
      return Number.isFinite(n) ? n : '';
    };

    const temperature = toNum(data.temperature);
    const humidity    = toNum(data.humidity);
    const pm1_0       = toNum(data.pm1_0);
    const pm2_5       = toNum(data.pm2_5);
    const pm10        = toNum(data.pm10);

    const sh = getSheet_();
    const ts = new Date();
    sh.appendRow([ts, temperature, humidity, pm1_0, pm2_5, pm10]);

    return jsonResponse_({ ok: true });
  } catch (err) {
    return jsonResponse_({ error: String(err) }, 500);
  }
}

function doGet(e) {
  try {
    const sh = getSheet_();
    const lastRow = sh.getLastRow();
    
    // ถ้าไม่มีข้อมูล ให้ส่ง object เปล่ากลับ (ไม่ใช่ error)
    if (lastRow < 2) {
      return jsonResponse_({
        timestamp: null,
        temperature: null,
        humidity: null,
        pm1_0: null,
        pm2_5: null,
        pm10: null
      });
    }
    
    // ดึงข้อมูลจากบรรทัดล่างสุด คอลัมน์ A-F โดยตรง
    // A = timestamp, B = temperature, C = humidity, D = pm1_0, E = pm2_5, F = pm10
    const timestamp = sh.getRange(lastRow, 1).getValue(); // คอลัมน์ A
    const temperature = sh.getRange(lastRow, 2).getValue(); // คอลัมน์ B
    const humidity = sh.getRange(lastRow, 3).getValue(); // คอลัมน์ C
    const pm1_0 = sh.getRange(lastRow, 4).getValue(); // คอลัมน์ D
    const pm2_5 = sh.getRange(lastRow, 5).getValue(); // คอลัมน์ E
    const pm10 = sh.getRange(lastRow, 6).getValue(); // คอลัมน์ F
    
    // Helper function to convert to number or null
    const toNumOrNull = (v) => {
      if (v === null || v === undefined || v === '') return null;
      const n = typeof v === 'string' ? parseFloat(v) : Number(v);
      return Number.isFinite(n) ? n : null;
    };
    
    // ส่งกลับเป็น JSON พร้อม timestamp
    const result = {
      timestamp: timestamp instanceof Date ? timestamp.toISOString() : (timestamp ? String(timestamp) : null),
      temperature: toNumOrNull(temperature),
      humidity: toNumOrNull(humidity),
      pm1_0: toNumOrNull(pm1_0),
      pm2_5: toNumOrNull(pm2_5),
      pm10: toNumOrNull(pm10)
    };
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ error: String(err) }, 500);
  }
}