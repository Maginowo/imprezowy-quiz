# Imprezowy Quiz 🎉

Gra w stylu teleturnieju: prowadzący otwiera stronę na laptopie lub TV, a goście skanują kod QR telefonem i odpowiadają.

Gra: **https://maginowo.github.io/imprezowy-quiz/**

## Typy pytań

- **Quiz**: 2–4 odpowiedzi.
- **Prawda / Fałsz**.
- **Wpisz odpowiedź**: gracz wpisuje tekst. Wielkość liter i polskie znaki nie mają znaczenia.
- **Suwak**: gracz wybiera liczbę. Im bliżej poprawnej, tym więcej punktów.
- **Układanka**: gracz przeciąga elementy na właściwe miejsca.
- **Ankieta**: bez punktów, wyniki jako wykres. Może być „Kto z nas…?”, wtedy opcjami są imiona z **listy imprezowiczów** (`guests` w `questions.js` albo w edytorze) lub nicki graczy.
- **Chmura słów**: bez punktów. Powtarzające się słowa rosną.
- **Pytanie otwarte**: wszyscy piszą odpowiedź. Są trzy warianty:
  - **głosowanie graczy**: każdy głos daje autorowi 200 pkt,
  - **wybiera prowadzący**: wybrane odpowiedzi dostają 1000 pkt,
  - **prowadzący ocenia poprawność**: pytanie z poprawną odpowiedzią. Prowadzący zaznacza dobre odpowiedzi, a punkty liczą się za szybkość.

Każde pytanie może mieć **⭐ podwójne punkty**, **zdjęcie** i własny czas.

## Jak grać

1. Otwórz adres gry na komputerze podłączonym do TV lub rzutnika.
2. Goście skanują kod QR, wpisują nick i pojawiają się na liście. Kliknięcie gracza w lobby go wyrzuca.
   Czekając na start, gracze mogą wpisywać dowolnie dużo słów do **chmury poczekalni** na ekranie głównym.
3. Zaznacz typy pytań, które chcesz w grze, i kliknij **Start**.
4. Przed każdym pytaniem jest odliczanie, żeby wszyscy zdążyli je przeczytać.
5. Klawisz **Spacja** przechodzi dalej. Po każdej zmianie ekranu przyciski są przez chwilę zablokowane (pasek na przycisku), żeby nie pominąć niczego przypadkiem.
6. W lewym dolnym rogu są **⏸ Pauza** (albo klawisz **P**) i **⏹ Zakończ grę**.
7. Przycisk **„Zagraj jeszcze raz”** jest w lewym górnym rogu ekranu końcowego.

Punkty: za dobrą odpowiedź od 500 do 1000 pkt. Im szybciej, tym więcej. Za serię trafień z rzędu jest bonus 🔥 (+100 za każde kolejne, maksymalnie +500).

## Zmiana pytań

**Sposób 1: edytor w przeglądarce.** W lobby kliknij **✏️ Edytuj pytania**. Zmiany zapisują się tylko w tej przeglądarce.
Żeby zostały na stałe, kliknij **⬇ Pobierz questions.js** i podmień plik na GitHubie: otwórz plik, kliknij ikonę ołówka, wklej treść i **Commit changes**.

**Sposób 2: plik `questions.js`.** Edytuj go na GitHubie. Opis formatu wszystkich typów jest na górze pliku.
Uwaga: w quizie numer poprawnej odpowiedzi `correct` liczy się **od 0**, czyli pierwsza odpowiedź to 0.

**Zdjęcia:** wrzuć plik do folderu `img` w repozytorium (*Add file → Upload files*) i wpisz w pytaniu `image: "img/nazwa.jpg"`.
Możesz też podać pełny link `https://…`.

## Wskazówki na imprezę

- Przekaźnik (TURN) jest włączony, więc telefony na danych komórkowych też powinny się połączyć.
- **Nie odświeżaj** strony prowadzącego w trakcie gry, bo pokój zniknie.
- Jeśli telefon gracza się rozłączy (np. wygasi ekran), sam połączy się ponownie i punkty zostaną.
- Potrzebny jest internet: do pierwszego połączenia używany jest darmowy serwer PeerJS.
