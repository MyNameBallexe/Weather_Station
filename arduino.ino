// Board: Arduino UNO/Nano (or similar)
// Sensors: DHT22 (temperature, humidity), PMS3003 (PM1.0/PM2.5/PM10)
// Output: JSON to Serial for Node-RED Serial In node
// Optional: MQTT publish (UNO R4 WiFi via WiFiS3 + ArduinoMqttClient, ESP8266/ESP32 via PubSubClient)

#include <DHT.h>
#if !defined(ARDUINO_UNOR4_WIFI)
#include <SoftwareSerial.h>
#endif

// ---------------------- Debug ----------------------
#ifndef PMS_DEBUG
#define PMS_DEBUG 1  // set to 0 to disable PMS debug logs
#endif

// ---------------------- MQTT (UNO R4 WiFi / ESP only) ----------------------
#if defined(ESP8266)
#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#elif defined(ESP32)
#include <WiFi.h>
#include <PubSubClient.h>
#elif defined(ARDUINO_UNOR4_WIFI)
#include <WiFiS3.h>
#include <ArduinoMqttClient.h>
#endif

// ---------------------- DHT22 ----------------------
#define DHTPIN 2
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

// ---------------------- PMS3003 --------------------
#if defined(ARDUINO_UNOR4_WIFI)
// UNO R4 WiFi: use hardware Serial1 for PMS3003 (recommended)
// Wiring: PMS TX -> D0 (RX1), PMS RX -> D1 (TX1), GND shared, VCC as per module
#define PMS_SERIAL Serial1
#else
// Classic UNO/Nano path: SoftwareSerial on pins 10(RX),11(TX)
// Wiring: PMS TX -> D10 (RX), PMS RX -> D11 (TX)
SoftwareSerial pmsSerial(10, 11); // RX, TX
#define PMS_SERIAL pmsSerial
#endif

// PMS3003 frame constants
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

// ---------------------- Timing ---------------------
unsigned long lastReadMs = 0;
const unsigned long readIntervalMs = 10000; // 10 seconds
unsigned long setupStartMs = 0;
unsigned long lastDhtRetryMs = 0;

// ---------------------- Network/MQTT config --------
#if defined(ESP8266) || defined(ESP32) || defined(ARDUINO_UNOR4_WIFI)
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* MQTT_HOST = "192.168.1.100"; // set your broker
const uint16_t MQTT_PORT = 1883;
const char* MQTT_TOPIC = "sensors/weather";

// Client types differ by platform
#if defined(ARDUINO_UNOR4_WIFI)
WiFiClient wifiClient;
MqttClient mqttClient(wifiClient);
#else
WiFiClient wifiClient;
PubSubClient mqttClient(wifiClient);
#endif

void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  #if defined(ESP8266) || defined(ESP32)
    WiFi.mode(WIFI_STA);
  #endif
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long t0 = millis();
  unsigned long lastCheck = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) {
    if (millis() - lastCheck >= 250) {
      lastCheck = millis();
    }
  }
}

void ensureMqtt() {
#if defined(ARDUINO_UNOR4_WIFI)
  if (mqttClient.connected()) return;
  mqttClient.setId("uno-r4-weather");
  mqttClient.setUsernamePassword("", "");
  mqttClient.connect(MQTT_HOST, MQTT_PORT);
#else
  if (mqttClient.connected()) return;
  mqttClient.setServer(MQTT_HOST, MQTT_PORT);
  String cid = String("ws-");
  unsigned long t0 = millis();
  unsigned long lastRetry = millis();
  while (!mqttClient.connected() && millis() - t0 < 10000) {
    if (millis() - lastRetry >= 500) {
      mqttClient.connect(cid.c_str());
      lastRetry = millis();
    }
  }
#endif
}
#endif

// ---------------------- Helpers --------------------
bool readPmsFrame(PmsData &out) {
  out.valid = false;
  
  // Sync to start bytes with timeout
  unsigned long syncStart = millis();
  bool gotStart = false;
  while (millis() - syncStart < 500) {
    if (!PMS_SERIAL.available()) {
      #if defined(ESP8266) || defined(ESP32)
        yield(); // Allow ESP to handle WiFi tasks
      #endif
      continue;
    }
    if (PMS_SERIAL.read() == PMS_START_1) {
      unsigned long t = millis();
      while (!PMS_SERIAL.available() && millis() - t < 50) {}
      if (PMS_SERIAL.available() && PMS_SERIAL.peek() == PMS_START_2) {
        PMS_SERIAL.read(); // consume 0x4D
        gotStart = true;
        #if PMS_DEBUG
        Serial.println(F("[PMS] Sync OK: 0x42 0x4D"));
        #endif
        break;
      }
    }
  }
  if (!gotStart) return false;

  // After 0x42 0x4D, next two bytes are frame length (high, low)
  unsigned long waitLenT0 = millis();
  while (PMS_SERIAL.available() < 2 && millis() - waitLenT0 < 100) {}
  if (PMS_SERIAL.available() < 2) return false;
  uint8_t lenHigh = PMS_SERIAL.read();
  uint8_t lenLow  = PMS_SERIAL.read();
  uint16_t frameLen = ((uint16_t)lenHigh << 8) | lenLow; // typically 28
  #if PMS_DEBUG
  Serial.print(F("[PMS] FrameLen: ")); Serial.println(frameLen);
  #endif

  // Read the payload (frameLen bytes)
  uint8_t buffer[40];
  if (frameLen > sizeof(buffer)) return false;
  unsigned long t0 = millis();
  uint16_t got = 0;
  while (got < frameLen && (millis() - t0) < 500) {
    if (PMS_SERIAL.available()) buffer[got++] = PMS_SERIAL.read();
  }
  if (got < frameLen) {
    #if PMS_DEBUG
    Serial.print(F("[PMS] Payload timeout, got ")); Serial.print(got); Serial.print(F("/")); Serial.println(frameLen);
    #endif
    return false;
  }

  // Compute checksum: sum of 0x42,0x4D,lenHi,lenLo and payload except checksum (last 2 bytes)
  uint16_t sum = PMS_START_1 + PMS_START_2 + lenHigh + lenLow;
  for (uint16_t i = 0; i < frameLen - 2; i++) sum += buffer[i];
  uint16_t checksum = ((uint16_t)buffer[frameLen - 2] << 8) | buffer[frameLen - 1];
  if (sum != checksum) {
    #if PMS_DEBUG
    Serial.print(F("[PMS] Checksum mismatch calc=")); Serial.print(sum);
    Serial.print(F(" recv=")); Serial.println(checksum);
    Serial.print(F("[PMS] First 12 bytes: "));
    for (int i = 0; i < 12 && i < frameLen; i++) { Serial.print(buffer[i], HEX); Serial.print(' '); }
    Serial.println();
    #endif
    return false;
  }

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
  #if PMS_DEBUG
  Serial.print(F("[PMS] OK pm1.0/2.5/10 (atm): "));
  Serial.print(out.pm1_0_atm); Serial.print('/');
  Serial.print(out.pm2_5_atm); Serial.print('/');
  Serial.println(out.pm10_0_atm);
  #endif
  return true;
}

void printJson(float temperature, float humidity, int pm1_0, int pm2_5, int pm10) {
  // Keys align with Node-RED and the website expectation
  // pm1_0, pm2_5, pm10, temperature, humidity
  Serial.print('{');
  Serial.print("\"temperature\":"); Serial.print(temperature, 1);
  Serial.print(',');
  Serial.print("\"humidity\":"); Serial.print(humidity, 1);
  Serial.print(',');
  Serial.print("\"pm1_0\":"); Serial.print(pm1_0);
  Serial.print(',');
  Serial.print("\"pm2_5\":"); Serial.print(pm2_5);
  Serial.print(',');
  Serial.print("\"pm10\":"); Serial.print(pm10);
  Serial.println('}');
}

void setup() {
  Serial.begin(9600);
  PMS_SERIAL.begin(9600);
  dht.begin();

  setupStartMs = millis();
  // Small warm-up for PMS and DHT (2 seconds)
  while (millis() - setupStartMs < 2000) {
    // Wait for warm-up
  }

  // Discard a few PMS frames to stabilize
  PmsData tmp;
  unsigned long frameDiscardStart = millis();
  for (int i = 0; i < 3; i++) {
    readPmsFrame(tmp);
    while (millis() - frameDiscardStart < (i + 1) * 200) {
      // Wait 200ms between frames
    }
  }

#if defined(ESP8266) || defined(ESP32) || defined(ARDUINO_UNOR4_WIFI)
  ensureWifi();
  ensureMqtt();
#endif
}

void loop() {
  const unsigned long now = millis();
  if (now - lastReadMs < readIntervalMs) return;
  lastReadMs = now;

  // Read DHT with basic retry
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (isnan(t) || isnan(h)) {
    // Wait 200ms before retry using millis()
    unsigned long retryStart = millis();
    while (millis() - retryStart < 200) {
      // Wait
    }
    t = dht.readTemperature();
    h = dht.readHumidity();
  }

  // Read PMS; if no fresh frame, keep last known (optional: set -1)
  static int last_pm1 = -1, last_pm25 = -1, last_pm10 = -1;
  PmsData pms{};
  if (readPmsFrame(pms) && pms.valid) {
    last_pm1  = (int)pms.pm1_0_atm;
    last_pm25 = (int)pms.pm2_5_atm;
    last_pm10 = (int)pms.pm10_0_atm;
  }

  // If DHT failed, set to -1 to indicate missing
  if (isnan(t)) t = -1;
  if (isnan(h)) h = -1;

  // Output to Serial
  printJson(t, h, last_pm1, last_pm25, last_pm10);

#if defined(ESP8266) || defined(ESP32) || defined(ARDUINO_UNOR4_WIFI)
  // MQTT publish same JSON payload
  ensureWifi();
  ensureMqtt();
  String payload;
  payload.reserve(96);
  payload += '{';
  payload += "\"temperature\":"; payload += String(t, 1);
  payload += ",\"humidity\":";    payload += String(h, 1);
  payload += ",\"pm1_0\":";       payload += String(last_pm1);
  payload += ",\"pm2_5\":";       payload += String(last_pm25);
  payload += ",\"pm10\":";        payload += String(last_pm10);
  payload += '}';
  #if defined(ARDUINO_UNOR4_WIFI)
    mqttClient.beginMessage(MQTT_TOPIC);
    mqttClient.print(payload);
    mqttClient.endMessage();
  #else
    mqttClient.publish(MQTT_TOPIC, payload.c_str());
    mqttClient.loop();
  #endif
#endif
}


