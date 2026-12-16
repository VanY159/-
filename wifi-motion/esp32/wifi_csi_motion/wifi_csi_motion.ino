/*
  Wi-Fi датчик руху на ESP32 (CSI)

  Плата слухає радіоефір на каналі твого роутера і для кожного кадру від роутера
  отримує CSI: як дійшла кожна з ~52 частот (підносіїв) Wi-Fi сигналу. Людина в кімнаті
  змінює відбиття, і амплітуди підносіїв починають стрибати. Це в десятки разів
  чутливіше, ніж звичайна сила сигналу.

  Пароль від Wi-Fi НЕ потрібен: плата лише слухає кадри, які роутер і так розсилає.

  Що потрібно: будь-яка плата ESP32 (класична ESP32-WROOM / DevKit, ESP32-S3).
  Arduino IDE: Плата "ESP32 Dev Module", ядро esp32 від Espressif.

  У Serial йдуть рядки:  CSI,<rssi>,<середня амплітуда>,<зміна від попереднього кадру>
  Програма wifi_motion.py читає їх:  python3 wifi_motion.py --source esp32

  Порада: постав плату на 2-5 метрів від роутера так, щоб кімната була між ними.
*/

#include <WiFi.h>
#include "esp_wifi.h"

// Назва твоєї мережі Wi-Fi (лише назва, без пароля)
const char *ROUTER_SSID = "MyWiFi";

static uint8_t routerMac[6];
static const int MAX_SC = 128;

// Дані з колбека передаємо в loop() через «поштову скриньку»
static volatile bool fresh = false;
static volatile int lastRssi = 0;
static volatile float lastAmp = 0, lastDiff = 0;
static float prevAmp[MAX_SC];
static int prevCount = 0;

void IRAM_ATTR onCsi(void *ctx, wifi_csi_info_t *info) {
  if (!info || !info->buf || memcmp(info->mac, routerMac, 6) != 0) return;
  if (fresh) return;  // loop ще не забрав попередній кадр

  int n = info->len / 2;
  if (n > MAX_SC) n = MAX_SC;
  float sum = 0, diff = 0;
  int used = 0;
  for (int i = 0; i < n; i++) {
    float im = info->buf[2 * i];
    float re = info->buf[2 * i + 1];
    float a = sqrtf(re * re + im * im);
    if (a < 0.5f) continue;  // порожні (пілотні/захисні) підносії
    sum += a;
    if (i < prevCount) diff += fabsf(a - prevAmp[i]);
    prevAmp[i] = a;
    used++;
  }
  if (used == 0) return;
  prevCount = n;
  lastAmp = sum / used;
  lastDiff = diff / used;
  lastRssi = info->rx_ctrl.rssi;
  fresh = true;
}

bool findRouter(int &channel) {
  Serial.printf("Шукаю мережу \"%s\"...\n", ROUTER_SSID);
  int found = WiFi.scanNetworks();
  for (int i = 0; i < found; i++) {
    if (WiFi.SSID(i) == ROUTER_SSID) {
      memcpy(routerMac, WiFi.BSSID(i), 6);
      channel = WiFi.channel(i);
      Serial.printf("Знайшов: канал %d, RSSI %d дБм\n", channel, WiFi.RSSI(i));
      return true;
    }
  }
  return false;
}

void setup() {
  Serial.begin(921600);
  delay(500);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();

  int channel = 1;
  while (!findRouter(channel)) {
    Serial.println("Мережу не знайдено. Перевір ROUTER_SSID у скетчі. Повтор через 5 с.");
    delay(5000);
  }

  esp_wifi_set_promiscuous(true);
  esp_wifi_set_channel(channel, WIFI_SECOND_CHAN_NONE);

  wifi_csi_config_t cfg = {};
  cfg.lltf_en = true;
  cfg.htltf_en = true;
  cfg.stbc_htltf2_en = true;
  cfg.ltf_merge_en = true;
  cfg.channel_filter_en = false;
  cfg.manu_scale = false;
  cfg.shift = 0;
  esp_wifi_set_csi_config(&cfg);
  esp_wifi_set_csi_rx_cb(onCsi, nullptr);
  esp_wifi_set_csi(true);
  Serial.println("CSI запущено. Слухаю роутер...");
}

void loop() {
  if (fresh) {
    Serial.printf("CSI,%d,%.3f,%.3f\n", lastRssi, lastAmp, lastDiff);
    fresh = false;
  }
  delay(2);
}
