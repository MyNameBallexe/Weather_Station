// ========================================
// การตั้งค่า
// ========================================

// 1) พิกัดสถานี
const STATION_LAT = 13.727496;
const STATION_LNG = 100.772400;

// 2) ชื่อสถานี (ทางเลือก)
const STATION_NAME = 'My Weather Station';

// 3) เก็บค่าล่าสุด
let LAST_TEMP;
let LAST_HUM;

// ========================================
// ⚠️ โค้ดหลัก (WebSocket) ⚠️
// ========================================

// ⚠️ แก้ไข IP, Port และ Path ให้ตรงกับ Node-RED ของคุณ
// (127.0.0.1 คือ localhost ซึ่งถูกต้องถ้าคุณรันบนเครื่องเดียวกัน)
const wsUrl = `ws://127.0.0.1:1880/ws/weather`; 

function connectWebSocket() {
    console.log("Connecting to WebSocket...", wsUrl);
    updateStatus('🟡 กำลังเชื่อมต่อ...', 'text-warning');
    
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log("WebSocket Connected!");
        updateStatus('🟢 เชื่อมต่อสำเร็จ', 'text-success');
    };

    // เมื่อได้รับข้อมูลใหม่จาก Node-RED
    ws.onmessage = (event) => {
        console.log("Message received:", event.data);
        try {
            // 1. แปลง JSON ที่ Node-RED ส่งมา
            const data = JSON.parse(event.data);

            // 2. สร้าง object ให้ตรงกับที่ฟังก์ชัน updateWeatherDisplay ต้องการ
            // (Node-RED ควรจะใส่ timestamp มาให้แล้ว)
            const normalized = {
                'Timestamp': data.timestamp, // ต้องมี timestamp
                'Temperature': data.temperature,
                'Humidity': data.humidity,
                'PM1.0': data.pm1_0,
                'PM2.5': data.pm2_5,
                'PM10': data.pm10
            };
            
            // 3. เรียกใช้ฟังก์ชันเดิมเพื่ออัปเดตหน้าจอ
            updateWeatherDisplay(normalized);

        } catch (err) {
            console.error("Failed to parse JSON:", err);
        }
    };

    ws.onclose = () => {
        console.log("WebSocket Disconnected. Reconnecting in 3 seconds...");
        updateStatus('🔴 ตัดการเชื่อมต่อ', 'text-danger');
        // พยายามต่อใหม่ทุก 3 วินาที
        setTimeout(connectWebSocket, 3000); 
    };

    ws.onerror = (err) => {
        console.error("WebSocket Error:", err);
        updateStatus('🔴 เกิดข้อผิดพลาด (WS)', 'text-danger');
        ws.close();
    };
}

// ========================================
// โค้ดเดิม (ฟังก์ชันแสดงผล)
// ========================================

function updateWeatherDisplay(data) {
    // ใช้ timestamp จากข้อมูลที่ส่งมา
    let displayTime;
    if (data['Timestamp']) {
        try {
            const ts = new Date(data['Timestamp']);
            displayTime = ts.toLocaleString('th-TH');
        } catch (e) {
            displayTime = new Date().toLocaleString('th-TH');
        }
    } else {
        displayTime = new Date().toLocaleString('th-TH');
    }
    
    const safeNum = (val) => {
        if (val === null || val === undefined) return undefined;
        const n = typeof val === 'string' ? parseFloat(val.replace(/,/g, '')) : Number(val);
        return Number.isFinite(n) ? n : undefined;
    };
    const tweenText = (el, from, to, suffix = '', digits = 1) => {
        if (!Number.isFinite(from)) from = to;
        const duration = 500;
        const start = performance.now();
        const animate = (t) => {
            const p = Math.min(1, (t - start) / duration);
            const value = from + (to - from) * p;
            el.textContent = `${value.toFixed(digits)}${suffix}`;
            if (p < 1) requestAnimationFrame(animate);
        };
        requestAnimationFrame(animate);
    };

    const temp = safeNum(data['Temperature']);
    const hum = safeNum(data['Humidity']);
    const pm1 = safeNum(data['PM1.0']);
    const pm25 = safeNum(data['PM2.5']);
    const pm10 = safeNum(data['PM10']);

    if (temp !== undefined) {
        const el = document.getElementById('temperature');
        const prev = parseFloat((el.textContent || '').replace(/[^0-9.-]/g, ''));
        tweenText(el, prev, temp, '°C', 1);
        document.getElementById('tableTemp').textContent = `${temp.toFixed(1)}°C`;
        document.getElementById('lastUpdate').textContent = displayTime;
        LAST_TEMP = temp;
    } else {
        document.getElementById('temperature').textContent = '--°C';
        document.getElementById('tableTemp').textContent = '--°C';
        LAST_TEMP = undefined; // เคลียร์ค่าถ้าข้อมูลไม่มา
    }
    
    if (hum !== undefined) {
        const el = document.getElementById('humidity');
        const prev = parseFloat((el.textContent || '').replace(/[^0-9.-]/g, ''));
        tweenText(el, prev, hum, '%', 1);
        document.getElementById('tableHumidity').textContent = `${hum.toFixed(1)}%`;
        document.getElementById('lastUpdate2').textContent = displayTime;
        LAST_HUM = hum;
    } else {
        document.getElementById('humidity').textContent = '--%';
        document.getElementById('tableHumidity').textContent = '--%';
        LAST_HUM = undefined; // เคลียร์ค่าถ้าข้อมูลไม่มา
    }

    if (pm1 !== undefined) {
        const el = document.getElementById('pm25');
        const prev = parseFloat((el.textContent || '').replace(/[^0-9.-]/g, ''));
        tweenText(el, prev, pm1, ' µg/m³', 1);
        document.getElementById('tablePM25').textContent = `${pm1.toFixed(1)} µg/m³`;
        document.getElementById('lastUpdate3').textContent = displayTime;
        updatePMCardColor('pm25Card', pm1, 25, 50);
    } else {
        document.getElementById('pm25').textContent = '-- µg/m³';
        document.getElementById('tablePM25').textContent = '-- µg/m³';
        updatePMCardColor('pm25Card', undefined, 25, 50); // ส่ง undefined เพื่อแสดง N/A
    }

    if (pm25 !== undefined) {
        const el = document.getElementById('pm10');
        const prev = parseFloat((el.textContent || '').replace(/[^0-9.-]/g, ''));
        tweenText(el, prev, pm25, ' µg/m³', 1);
        document.getElementById('tablePM10').textContent = `${pm25.toFixed(1)} µg/m³`;
        document.getElementById('lastUpdate4').textContent = displayTime;
        updatePMCardColor('pm10Card', pm25, 50, 100);
    } else {
        document.getElementById('pm10').textContent = '-- µg/m³';
        document.getElementById('tablePM10').textContent = '-- µg/m³';
        updatePMCardColor('pm10Card', undefined, 50, 100); // ส่ง undefined เพื่อแสดง N/A
    }

    if (pm10 !== undefined) {
        const el = document.getElementById('pm100');
        const prev = parseFloat((el.textContent || '').replace(/[^0-9.-]/g, ''));
        tweenText(el, prev, pm10, ' µg/m³', 1);
        document.getElementById('tablePM100').textContent = `${pm10.toFixed(1)} µg/m³`;
        document.getElementById('lastUpdate5').textContent = displayTime;
        updatePMCardColor('pm100Card', pm10, 100, 200);
    } else {
        document.getElementById('pm100').textContent = '-- µg/m³';
        document.getElementById('tablePM100').textContent = '-- µg/m³';
        updatePMCardColor('pm100Card', undefined, 100, 200); // ส่ง undefined เพื่อแสดง N/A
    }
    
    // อัปเดต Badges และ Popovers
    setTempHumidityBadges(LAST_TEMP, LAST_HUM); // ⬅️ เรียกใช้ฟังก์ชันที่แก้ไขแล้ว
    initPopovers();
}

function updatePMCardColor(cardId, value, goodThreshold, moderateThreshold) {
    const card = document.getElementById(cardId);
    card.classList.remove('pm-good', 'pm-moderate', 'pm-unhealthy', 'pm-gradient');

    const statusCellId =
        cardId === 'pm25Card' ? 'tablePM25' : cardId === 'pm10Card' ? 'tablePM10' : 'tablePM100';
    const td = document.getElementById(statusCellId).closest('tr').querySelector('td.text-center');
    let badgeCls = 'cute-na'; let label = 'N/A'; let detail = 'ไม่มีข้อมูล';
    
    if (Number.isFinite(value)) {
        if (value <= goodThreshold) { 
            card.classList.add('pm-good');
            badgeCls = 'cute-ok'; label = 'ดี'; detail = 'คุณภาพอากาศดี เหมาะต่อกิจกรรมกลางแจ้ง | Good air quality.'; 
        }
        else if (value <= moderateThreshold) { 
            card.classList.add('pm-moderate');
            badgeCls = 'cute-mid'; label = 'ปานกลาง'; detail = 'อาจมีผลกับผู้ที่ไวต่อมลพิษ | May affect sensitive groups.'; 
        }
        else { 
            card.classList.add('pm-unhealthy');
            badgeCls = 'cute-bad'; label = 'ไม่ดี'; detail = 'หลีกเลี่ยงกิจกรรมกลางแจ้ง ใส่หน้ากาก | Unhealthy, limit outdoor activity.'; 
        }
    } else {
        card.classList.add('pm-gradient'); // สี default ถ้าไม่มีข้อมูล
    }
    
    const badge = document.createElement('span');
    badge.className = `cute-badge ${badgeCls}`;
    badge.textContent = label;
    badge.style.cursor = 'pointer';
    badge.setAttribute('tabindex', '0');
    badge.setAttribute('data-bs-toggle', 'popover');
    badge.setAttribute('data-bs-trigger', 'hover focus');
    badge.setAttribute('data-bs-custom-class', 'cute-pop pop-anim');
    badge.setAttribute('data-bs-placement', 'top');
    const title = cardId === 'pm25Card' ? 'PM1.0' : cardId === 'pm10Card' ? 'PM2.5' : 'PM10';
    const advice = label === 'ดี'
        ? 'แนะนำ: ทำกิจกรรมกลางแจ้งได้ตามปกติ'
        : label === 'ปานกลาง'
        ? 'แนะนำ: ผู้ไวต่อมลพิษควรลดกิจกรรมกลางแจ้ง'
        : (label === 'ไม่ดี' ? 'แนะนำ: ใส่หน้ากาก/หลีกเลี่ยงกิจกรรมกลางแจ้ง' : 'รอข้อมูล...');
    
    const body = `${detail}<br><small>${advice} • Current: ${Number.isFinite(value) ? value.toFixed(1) : '--'} µg/m³</small>`;
    badge.setAttribute('data-bs-title', `${title} • ${label}`);
    badge.setAttribute('data-bs-html', 'true');
    badge.setAttribute('data-bs-content', body);
    td.innerHTML = '';
    td.appendChild(badge);
}

function setTempHumidityBadges(temp, hum) {
    const rows = [
        { 
            id: 'tableTemp', 
            value: temp, 
            unit: '°C', 
            title: 'Temperature', 
            ranges: [
                {max: 32, cls: 'cute-ok', label: 'สบาย', detail: 'อุณหภูมิสบาย | Comfortable.', advice: 'ดื่มน้ำเพียงพอ ทำกิจกรรมได้ปกติ | Stay hydrated; normal activities.'},
                {max: 37, cls: 'cute-mid', label: 'ร้อน', detail: 'อาจไม่สบาย | Warm.', advice: 'พักเป็นระยะ หลีกเลี่ยงแดดจัด ดื่มน้ำบ่อย ๆ | Take breaks, avoid direct sun, hydrate.'},
                {max: Infinity, cls: 'cute-bad', label: 'ร้อนมาก', detail: 'เสี่ยงฮีทสโตรก | Risk of heat stress.', advice: 'จำกัดกิจกรรมกลางแจ้ง เฝ้าระวังอาการฮีทสโตรก | Limit outdoor activity; watch for heat stress.'}
            ]
        },
        { 
            id: 'tableHumidity', 
            value: hum, 
            unit: '%', 
            title: 'Humidity', 
            ranges: [
                {max: 70, cls: 'cute-ok', label: 'เหมาะสม', detail: 'ความชื้นเหมาะสม | Optimal humidity.', advice: 'ระบายอากาศตามปกติ ลดความอับชื้น | Normal ventilation; keep space dry.'},
                {max: 85, cls: 'cute-mid', label: 'ชื้น', detail: 'อาจอึดอัด | Humid.', advice: 'เพิ่มการระบายอากาศ/เปิดพัดลม ดูดอากาศ หรือใช้เครื่องลดความชื้น | Increase ventilation/dehumidify.'},
                {max: Infinity, cls: 'cute-bad', label: 'ชื้นมาก', detail: 'เสี่ยงรา/ไม่สบาย | Very humid.', advice: 'High mold risk; use dehumidifier/AC.'}
            ]
        }
    ];

    rows.forEach(r => {
        const td = document.getElementById(r.id).closest('tr').querySelector('td.text-center');
        let badgeCls = 'cute-na';
        let label = 'N/A';
        let detail = 'ไม่มีข้อมูล';
        let advice = 'รอข้อมูล...';
        
        // ตรวจสอบว่ามีค่าหรือไม่
        if (Number.isFinite(r.value)) {
            // ถ้ามีค่า ให้หาช่วงที่เหมาะสม
            const range = r.ranges.find(x => r.value <= x.max) || r.ranges[r.ranges.length - 1];
            badgeCls = range.cls;
            label = range.label;
            detail = range.detail;
            advice = range.advice;
        }
        // ถ้าไม่มีค่า (r.value คือ undefined), มันจะใช้ค่า default 'cute-na', 'N/A'

        const badge = document.createElement('span');
        badge.className = `cute-badge ${badgeCls}`;
        badge.textContent = label;
        badge.style.cursor = 'pointer';
        badge.setAttribute('tabindex', '0');
        badge.setAttribute('data-bs-toggle', 'popover');
        badge.setAttribute('data-bs-trigger', 'hover focus');
        badge.setAttribute('data-bs-custom-class', 'cute-pop pop-anim');
        badge.setAttribute('data-bs-placement', 'top');

        const body = `${detail}<br><small>คำแนะนำ: ${advice} • Current: ${Number.isFinite(r.value) ? r.value.toFixed(1) : '--'} ${r.unit}</small>`;
        badge.setAttribute('data-bs-title', `${r.title} • ${label}`);
        badge.setAttribute('data-bs-html', 'true');
        badge.setAttribute('data-bs-content', body);
        
        td.innerHTML = '';
        td.appendChild(badge);
    });
}

function updateStatus(message, bootstrapColorClass) {
    const el = document.getElementById('status');
    el.textContent = message;
    el.className = `fs-3 fw-bold ${bootstrapColorClass} mb-1`;
}

// 🌟 ========================================
// 🌟 ฟังก์ชันที่แก้ไข Popover Bug แล้ว 🌟
// 🌟 ========================================
function initPopovers() {
    const popoverTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="popover"]'));
    popoverTriggerList.forEach((el) => {
        const existing = bootstrap.Popover.getInstance(el);
        if (existing) existing.dispose();
        
        // สร้าง Popover instance ใหม่
        const pop = new bootstrap.Popover(el);
        
        el.addEventListener('shown.bs.popover', () => {
            // B5 5.x ใช้ .tip (property)
            // B4.x ใช้ .getTipElement() (function)
            const tip = pop.tip; // ⬅️ แก้ไขจุดนี้แล้ว
            if (tip) {
                tip.classList.add('show');
            }
        });
    });
}

function initMap() {
    const map = L.map('map').setView([STATION_LAT, STATION_LNG], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map);
    const marker = L.marker([STATION_LAT, STATION_LNG]).addTo(map);
    
    // ลิงก์ไปยัง Google Sheet ถูกลบออก เพราะเราไม่ได้ใช้แล้ว
    marker.bindPopup(`
        <div class="text-center">
            <h3 class="fw-bold h6">${STATION_NAME}</h3>
            <p class="small text-body-secondary">สถานีตรวจวัดอากาศ</p>
        </div>
    `).openPopup();
}

function initThemeToggle() {
    const themeToggle = document.getElementById('themeToggle');
    const themeIcon = document.getElementById('themeIcon');
    const themeText = document.getElementById('themeText');
    const root = document.documentElement;
    const body = document.body;
    const saved = localStorage.getItem('theme') || 'light';
    const applyTheme = (mode) => {
        const isDark = mode === 'dark';
        root.setAttribute('data-bs-theme', isDark ? 'dark' : 'light');
        body.classList.toggle('bg-light', !isDark);
        body.classList.toggle('bg-dark', isDark);
        if (isDark) {
            themeIcon.textContent = '☀️';
            themeText.textContent = 'Light Mode';
        } else {
            themeIcon.textContent = '🌙';
            themeText.textContent = 'Dark Mode';
        }
    };
    applyTheme(saved);
    themeToggle.addEventListener('click', () => {
        const isDark = root.getAttribute('data-bs-theme') === 'dark';
        const next = isDark ? 'light' : 'dark';
        applyTheme(next);
        localStorage.setItem('theme', next);
    });
}

// เนื่องจากเราใช้ <script src="script.js"></script> (โดยไม่มี defer หรือ async)
// เราควรจะรอให้ DOM โหลดเสร็จก่อน
// แต่ถ้าคุณย้าย <script src="script.js"></script> ไปไว้ท้าย <body>
// หรือใช้ defer (แบบที่ผมทำใน index.html) โค้ดส่วนนี้จะปลอดภัยกว่า
// ถ้าใช้ defer หรือย้าย script ไปท้าย body, DOMContentLoaded อาจจะไม่จำเป็น
// แต่เพื่อความปลอดภัยสูงสุด ผมจะยังคงใช้ DOMContentLoaded ครับ
document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    initMap();
    // เริ่มการเชื่อมต่อ WebSocket
    connectWebSocket();
});