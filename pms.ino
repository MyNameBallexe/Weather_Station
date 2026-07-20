// Simple PMS3003 reader
// - Classic UNO/Nano: SoftwareSerial pins 10 (RX), 11 (TX)
// - Arduino UNO R4 WiFi: uses hardware Serial1 (PMS TX->D0/RX1, PMS RX->D1/TX1)
// Prints PM values to Serial at 9600 baud, no post-processing

#if !defined(ARDUINO_UNOR4_WIFI)
#include <SoftwareSerial.h>
#endif

#if defined(ARDUINO_UNOR4_WIFI)
#define PMS_SERIAL Serial1
#else
SoftwareSerial pmsSerial(10, 11); // RX, TX
#define PMS_SERIAL pmsSerial
#endif

const uint8_t PMS_START_1 = 0x42;
const uint8_t PMS_START_2 = 0x4D;

struct PmsData {
  uint16_t pm1_0_cf1;
  uint16_t pm2_5_cf1;
  uint16_t pm10_0_cf1;
  uint16_t pm1_0_atm;
  uint16_t pm2_5_atm;
  uint16_t pm10_0_atm;
  bool valid;
};

bool readPmsFrame(PmsData &out) {
  out.valid = false;

  // Find start bytes 0x42 0x4D with a small timeout
  unsigned long tStart = millis();
  bool gotStart = false;
  while (millis() - tStart < 500) {
    if (!PMS_SERIAL.available()) { delay(2); continue; }
    if (PMS_SERIAL.read() == PMS_START_1) {
      unsigned long t = millis();
      while (!PMS_SERIAL.available() && millis() - t < 50) {}
      if (PMS_SERIAL.available() && PMS_SERIAL.peek() == PMS_START_2) {
        PMS_SERIAL.read();
        gotStart = true;
        break;
      }
    }
  }
  if (!gotStart) return false;

  // Read frame length
  unsigned long tLen = millis();
  while (PMS_SERIAL.available() < 2 && millis() - tLen < 100) {}
  if (PMS_SERIAL.available() < 2) return false;
  uint8_t lenHigh = PMS_SERIAL.read();
  uint8_t lenLow  = PMS_SERIAL.read();
  uint16_t frameLen = ((uint16_t)lenHigh << 8) | lenLow; // usually 28

  // Read payload
  uint8_t buffer[40];
  if (frameLen > sizeof(buffer)) return false;
  unsigned long t0 = millis();
  uint16_t got = 0;
  while (got < frameLen && (millis() - t0) < 500) {
    if (PMS_SERIAL.available()) buffer[got++] = PMS_SERIAL.read();
  }
  if (got < frameLen) return false;

  // Verify checksum
  uint16_t sum = PMS_START_1 + PMS_START_2 + lenHigh + lenLow;
  for (uint16_t i = 0; i < frameLen - 2; i++) sum += buffer[i];
  uint16_t checksum = ((uint16_t)buffer[frameLen - 2] << 8) | buffer[frameLen - 1];
  if (sum != checksum) return false;

  auto rd16 = [&](uint8_t i) -> uint16_t {
    return ((uint16_t)buffer[i] << 8) | buffer[i + 1];
  };

  out.pm1_0_cf1  = rd16(0);
  out.pm2_5_cf1  = rd16(2);
  out.pm10_0_cf1 = rd16(4);
  out.pm1_0_atm  = rd16(6);
  out.pm2_5_atm  = rd16(8);
  out.pm10_0_atm = rd16(10);
  out.valid = true;
  return true;
}

void setup() {
  Serial.begin(9600);
  PMS_SERIAL.begin(9600);
  #if defined(ARDUINO_UNOR4_WIFI)
    Serial.println(F("PMS3003 Reader (UNO R4 WiFi using Serial1: PMS TX->D0 RX1, PMS RX->D1 TX1)"));
  #else
    Serial.println(F("PMS3003 Reader (SoftwareSerial pins RX=10, TX=11)"));
  #endif
  // Flush any stale bytes
  while (PMS_SERIAL.available()) PMS_SERIAL.read();
}

void loop() {
  PmsData pms{};
  if (readPmsFrame(pms) && pms.valid) {
    Serial.print(F("PM1.0(CF1): ")); Serial.print(pms.pm1_0_cf1);
    Serial.print(F("  PM2.5(CF1): ")); Serial.print(pms.pm2_5_cf1);
    Serial.print(F("  PM10(CF1): ")); Serial.print(pms.pm10_0_cf1);
    Serial.print(F("  |  PM1.0(ATM): ")); Serial.print(pms.pm1_0_atm);
    Serial.print(F("  PM2.5(ATM): ")); Serial.print(pms.pm2_5_atm);
    Serial.print(F("  PM10(ATM): ")); Serial.println(pms.pm10_0_atm);
  } else {
    // Brief heartbeat to indicate we are alive but no frame yet
    static unsigned long lastMsg = 0;
    if (millis() - lastMsg > 1000) {
      Serial.println(F("(waiting for PMS3003 frame...)"));
      lastMsg = millis();
    }
  }
}


