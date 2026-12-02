# Plan pilotażowego wdrożenia systemu ClassSpace

## 1. Zakres pilotażu (4 tygodnie)
- **Obszar:** Piętro 1 budynku TO (sale komputerowe `100`, `101`, `104`, `108`, `109`, `110/111`, pracownia `115`, aula `113` oraz sale `102`, `105`, `107`, `114`) + stanowisko Portierni.
- **Grupa docelowa:** 10–15 wykładowców Katedry Informatyki, 2 pracowników portierni, 1 administrator IT.

## 2. Kryteria sukcesu (KPI)
- **0 konfliktów rezerwacji** w okresie pilotażu.
- Średni czas wyszukania i rezerwacji sali poniżej **45 sekund**.
- Dostępność usługi (`/health`) na poziomie **>= 99,5%**.
- Czas reakcji portierni na zgłoszenie usterki poniżej **30 minut**.

## 3. Etapy wdrożenia
1. **Tydzień 1:** Konfiguracja SMTP i Microsoft Entra ID (SSO), uruchomienie kopii zapasowych, szkolenie portierni i wykładowców.
2. **Tygodnie 2–3:** Równoległa praca systemu w budynku TO i przegląd logów oraz metryk AI.
3. **Tydzień 4:** Ankieta użyteczności/WCAG, wdrożenie poprawek i rozszerzenie na cały budynek TO (piętra -1, 0, 1, 2).
