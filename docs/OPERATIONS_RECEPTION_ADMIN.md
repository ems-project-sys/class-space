# Instrukcja operacyjna – Portiernia i Administrator (ClassSpace)

## Portiernia (rola `portiernia`)
- **Rezerwacje i klucze:** Podgląd aktywnych rezerwacji, filtrowanie po dacie i statusie oraz anulowanie rezerwacji z podaniem powodu.
- **Obsługa usterek:** Zmiana statusu usterki (`OPEN` -> `IN_PROGRESS`) oraz zamknięcie z opisem naprawy, co automatycznie odblokowuje salę.
- **Dziennik zdarzeń:** Podgląd bieżących logów operacyjnych w zakładce **Logi i monitoring**.

## Administrator (rola `admin`)
- Pełen zestaw funkcji portierni oraz zarządzanie salami, użytkownikami i rolami, odblokowywanie kont po brute-force i monitoring metryk AI.

## Procedura kopii zapasowej i odtwarzania bazy
- **Kopia zapasowa:** `.\scripts\backup-db.ps1 -DatabaseUrl "$env:DATABASE_URL"` (retencja 14 dni).
- **Odtwarzanie awaryjne:** zatrzymać backend, uruchomić `.\scripts\restore-db.ps1 -BackupFile ".\backups\<plik>.dump" -DatabaseUrl "$env:DATABASE_URL"`, sprawdzić `/health` i uruchomić backend.
