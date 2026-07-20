// --- 1. กำหนดค่ามาตรฐาน ---

// เกณฑ์ฝุ่น (PM2.5 อ้างอิงจากงานวิจัย, อื่นๆ เป็นค่าทั่วไป)
const PM2_5_THRESHOLD = 100.0; // !! เกณฑ์จากงานวิจัย !!
const PM10_THRESHOLD = 80.0;   // เกณฑ์ทั่วไป (สีส้ม)
const PM1_THRESHOLD = 25.0;    // เกณฑ์ทั่วไป

// เกณฑ์อุณหภูมิ (ที่คุณเคยใช้)
const TEMP_THRESHOLD = 25.0; 
// --------------------------------------------------------

// 2. ดึงข้อมูลจาก msg.payload
let data = msg.payload;
let temperature = parseFloat(temperature);
let humidity = parseFloat(humidity);
let pm1 = parseFloat(pm1_0);
let pm2_5 = parseFloat(pm2_5);
let pm10 = parseFloat(pm10);

// 3. ตรวจสอบว่าค่าใดเกินมาตรฐานบ้าง
let alert_pm2_5 = pm2_5 > PM2_5_THRESHOLD;
let alert_pm10 = pm10 > PM10_THRESHOLD;
let alert_pm1 = pm1 > PM1_THRESHOLD;
let alert_temp = temperature > TEMP_THRESHOLD; // <--- เพิ่มเช็คอุณหภูมิ

// 4. เงื่อนไข: แจ้งเตือนถ้าค่า ใดค่าหนึ่ง เกินเกณฑ์ (รวมอุณหภูมิแล้ว)
if (alert_pm2_5 || alert_pm10 || alert_pm1 || alert_temp) {

    // 5. เตรียม message ที่จะส่ง
    msg.headers = { "Content-Type": "application/json" };
    
    let messageText = ` **แจ้งเตือนค่าเกินเกณฑ์** \n`;

    // 🌡️ อุณหภูมิ
    if (alert_temp) {
        messageText += `🌡️ อุณหภูมิ: **${temperature}°C** (สูงกว่าเกณฑ์ ${TEMP_THRESHOLD}°C)\n`;
    } else {
        messageText += `🌡️ อุณหภูมิ: ${temperature}°C\n`;
    }

    // 💧 ความชื้น (แสดงค่าปกติ)
    messageText += `💧 ความชื้น: ${humidity}%\n`;
    messageText += `------------------\n`;

    // ‼️ PM2.5 (ตามเกณฑ์วิจัย)
    if (alert_pm2_5) {
        messageText += `‼️ PM2.5: **${pm2_5}** (สูงกว่าเกณฑ์วิจัย ${PM2_5_THRESHOLD})\n`;
    } else {
        messageText += `💨 PM2.5: ${pm2_5}\n`;
    }

    // ‼️ PM10 (ตามเกณฑ์ทั่วไป)
    if (alert_pm10) {
        messageText += `‼️ PM10: **${pm10}** (สูงกว่าเกณฑ์ ${PM10_THRESHOLD})\n`;
    } else {
        messageText += `💨 PM10: ${pm10}\n`;
    }
    
    // ‼️ PM1 (ตามเกณฑ์ทั่วไป)
    if (alert_pm1) {
        messageText += `‼️ PM1: **${pm1}** (สูงกว่าเกณฑ์ ${PM1_THRESHOLD})\n`;
    } else {
        messageText += `💨 PM1: ${pm1}\n`;
    }

    // 6. นำข้อความไปใส่ใน msg.payload เพื่อส่ง
    msg.payload = {
        chat_id: 7998421011, // หมายเลข chat_id ของคุณ
        text: messageText,
        parse_mode: "Markdown" // ใช้ Markdown เพื่อทำตัวหนา
    };
    
    return msg;
}
 
// ถ้าทุกอย่างปกติ (ไม่มีค่าใดเกินเกณฑ์)
// ให้ return null เพื่อหยุด Flow ไม่ต้องส่งข้อความ
return null;