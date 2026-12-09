/*
  SERWER PRZEKAŹNIKOWY (TURN) – pomaga, gdy telefony na danych komórkowych nie mogą się połączyć.

  1. Załóż darmowe konto na https://www.metered.ca/stun-turn
  2. W panelu Metered utwórz aplikację, a potem w zakładce "TURN Server" znajdź:
       - nazwę aplikacji (adres wygląda tak: TWOJA-NAZWA.metered.live)
       - API Key
  3. Wpisz je poniżej (w cudzysłowach) i zapisz plik.

  Zostaw puste, żeby grać bez przekaźnika (wystarczy, gdy wszyscy są w tym samym Wi-Fi).
*/
window.TURN_CONFIG = {
  meteredApp: "",   // np. "imprezowy-quiz"  (sama nazwa, bez .metered.live)
  apiKey: "",       // klucz API z panelu Metered
};
