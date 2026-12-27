// Standalone RC522 test — no WiFi, no MQTT. Just checks the reader.
//
// It prints the chip version every 2 seconds and reads any card you tap.
// Use it to find a bad wire/joint (wiggle wires while watching the version)
// or to decide if the module itself is dead.
//
// Healthy version = 0x91 or 0x92. 0x00/0xFF = no comms. 0x82 or other = a
// flaky connection or a bad module. A failed self-test alone is NOT fatal —
// many clones fail it but still read cards, so trust the "CARD UID" line.

#include <SPI.h>
#include <MFRC522.h>

// ---- RC522 -> ESP32 pin map (edit to match your wiring) -------------------
#define PIN_SCK   18
#define PIN_MISO  21   // <-- suspect line. To test if ESP32 GPIO19 is bad,
                       //     change this to 21, move the MISO wire to D21, re-upload.
#define PIN_MOSI  23
#define PIN_SS     5
#define PIN_RST   22

MFRC522 rfid(PIN_SS, PIN_RST);

static void printVersion() {
  byte v = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  Serial.print("VersionReg = 0x");
  if (v < 0x10) Serial.print('0');
  Serial.print(v, HEX);
  if (v == 0x91 || v == 0x92)      Serial.println("  <- GOOD (genuine RC522)");
  else if (v == 0x90 || v == 0x12) Serial.println("  <- OK clone");
  else if (v == 0x00 || v == 0xFF) Serial.println("  <- NO COMMS (wiring/power/SS/RST)");
  else                             Serial.println("  <- BAD/UNSTABLE (MISO contact, solder joint, or dead module)");
}

void setup() {
  Serial.begin(115200);
  delay(400);
  Serial.println("\n\n=== RC522 standalone test ===");
  Serial.printf("Pins: SCK=%d  MISO=%d  MOSI=%d  SS=%d  RST=%d\n",
                PIN_SCK, PIN_MISO, PIN_MOSI, PIN_SS, PIN_RST);

  SPI.begin(PIN_SCK, PIN_MISO, PIN_MOSI, PIN_SS);
  rfid.PCD_Init();
  delay(50);
  printVersion();
  Serial.println(rfid.PCD_PerformSelfTest()
                   ? "Self-test: PASSED"
                   : "Self-test: FAILED (clones often fail this but still read cards)");
  rfid.PCD_Init(); // self-test leaves the chip in a special state; re-init for normal use

  Serial.println("\nTap a card on the reader.");
  Serial.println("(Version reprints every 2s — WIGGLE each wire while watching: if the");
  Serial.println(" value jumps or snaps to 0x92, that wire/joint is your fault.)\n");
}

static unsigned long lastVer = 0;

void loop() {
  if (millis() - lastVer > 2000) {
    lastVer = millis();
    printVersion();
  }

  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;

  Serial.print(">>> CARD READ OK  UID: ");
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) Serial.print('0');
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  MFRC522::PICC_Type t = rfid.PICC_GetType(rfid.uid.sak);
  Serial.print("   type: ");
  Serial.println(rfid.PICC_GetTypeName(t));

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}
