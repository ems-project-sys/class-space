-- Dezaktywacja starych testowych sal z fazy prototypu (bez naruszania kluczy obcych)
UPDATE "Room" SET "isActive" = false WHERE "id" IN ('AULA_A', 'LAB_1');

-- Uniwersytet WSB Merito Gdynia - Budynek TO (sale dydaktyczne i pracownie, bez sekcji TEB)
INSERT INTO "Room" (
  "id", "name", "building", "floor", "type", "capacity", "hasProjector", "equipment", "isActive", "createdAt", "updatedAt"
)
VALUES
  -- Piętro -1
  ('PWN8A',   'Studio Filmowe',                                                 'TO', -1, 'Pracownia Specjalistyczna', 16, true,  ARRAY['Studio filmowe', 'Oświetlenie studyjne', 'Kamery', 'Rzutnik'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

  -- Piętro 0 (Parter)
  ('5',       'Sala dydaktyczna 5',                                             'TO',  0, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('8',       'Pracownia VR i Pracownia Logistyki',                             'TO',  0, 'Pracownia Specjalistyczna', 24, true,  ARRAY['Gogle VR', 'Pracownia VR', 'Pracownia Logistyki', 'Rzutnik'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('9',       'Sala dydaktyczna 9',                                             'TO',  0, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('10',      'Pracownia Kryminalistyczna',                                     'TO',  0, 'Pracownia Specjalistyczna', 20, true,  ARRAY['Pracownia kryminalistyczna', 'Stanowiska analityczne', 'Rzutnik'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('15',      'Aula 15',                                                        'TO',  0, 'Aula Wykładowa',           120, true,  ARRAY['Rzutnik', 'Nagłośnienie', 'Mikrofon'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

  -- Piętro 1
  ('100',     'Sala komputerowa 100',                                           'TO',  1, 'Lab. Komputerowe',          24, true,  ARRAY['Komputery', 'Rzutnik', 'Sieć LAN'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('101',     'Sala komputerowa 101',                                           'TO',  1, 'Lab. Komputerowe',          24, true,  ARRAY['Komputery', 'Rzutnik', 'Sieć LAN'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('102',     'Sala dydaktyczna 102',                                           'TO',  1, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('104',     'Laboratorium Inżynierskie (Technika Cyfrowa, Elektronika) / PC', 'TO',  1, 'Lab. Komputerowe',          24, true,  ARRAY['Komputery', 'Laboratorium inżynierskie', 'Technika cyfrowa', 'Elektronika', 'Rzutnik'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('105',     'Sala dydaktyczna 105',                                           'TO',  1, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('107',     'Sala dydaktyczna 107',                                           'TO',  1, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('108',     'Sala komputerowa 108',                                           'TO',  1, 'Lab. Komputerowe',          24, true,  ARRAY['Komputery', 'Rzutnik', 'Sieć LAN'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('109',     'Sala komputerowa 109',                                           'TO',  1, 'Lab. Komputerowe',          24, true,  ARRAY['Komputery', 'Rzutnik', 'Sieć LAN'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('110/111', 'Pracownia do projektowania aplikacji',                           'TO',  1, 'Lab. Komputerowe',          28, true,  ARRAY['Komputery', 'Projektowanie aplikacji', 'Rzutnik', 'Sieć LAN'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('113',     'Aula 113',                                                       'TO',  1, 'Aula Wykładowa',           120, true,  ARRAY['Rzutnik', 'Nagłośnienie', 'Mikrofon'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('114',     'Sala dydaktyczna 114',                                           'TO',  1, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('115',     'Pracownia RFID',                                                 'TO',  1, 'Pracownia Specjalistyczna', 20, true,  ARRAY['Pracownia RFID', 'Czytniki RFID', 'Rzutnik'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),

  -- Piętro 2
  ('201',     'Sala dydaktyczna 201',                                           'TO',  2, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('202',     'Sala dydaktyczna 202',                                           'TO',  2, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('207',     'Sala dydaktyczna 207',                                           'TO',  2, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('209',     'Sala dydaktyczna 209',                                           'TO',  2, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('210',     'Sala dydaktyczna 210',                                           'TO',  2, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('211',     'Sala dydaktyczna 211',                                           'TO',  2, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('213',     'Sala dydaktyczna 213',                                           'TO',  2, 'Sala Ćwiczeniowa',          30, true,  ARRAY['Rzutnik', 'Tablica suchościeralna'], true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO UPDATE SET
  "name"         = EXCLUDED."name",
  "building"     = EXCLUDED."building",
  "floor"        = EXCLUDED."floor",
  "type"         = EXCLUDED."type",
  "capacity"     = EXCLUDED."capacity",
  "hasProjector" = EXCLUDED."hasProjector",
  "equipment"    = EXCLUDED."equipment",
  "isActive"     = true,
  "updatedAt"    = CURRENT_TIMESTAMP;