# Imprezowy Quiz 🎉

Gra w stylu teleturnieju: prowadzący otwiera stronę na laptopie lub TV, a goście skanują kod QR telefonem i odpowiadają.

Typy pytań:
- **Quiz**: 2–4 odpowiedzi.
- **Prawda / Fałsz**.
- **Wpisz odpowiedź**: gracz wpisuje tekst. Wielkość liter i polskie znaki nie mają znaczenia.
- **Suwak**: gracz wybiera liczbę. Im bliżej poprawnej, tym więcej punktów.
- **Układanka**: gracz układa elementy w dobrej kolejności.
- **Chmura słów**: bez punktów. Powtarzające się słowa rosną. Prowadzący może kliknąć słowo, żeby je ukryć.
- **Pytanie otwarte**: wszyscy piszą odpowiedź, potem głosują na najlepszą. Każdy głos daje 200 pkt.

## Publikacja na GitHub Pages (jednorazowo, ok. 5 minut)

1. Zaloguj się na https://github.com, kliknij **+** → **New repository**.
2. Nazwa repozytorium, np. `quiz`. Zaznacz **Public** i kliknij **Create repository**.
3. Na stronie nowego repozytorium kliknij link **uploading an existing file**.
4. Przeciągnij pliki: `index.html`, `app.js`, `style.css`, `questions.js`. Kliknij **Commit changes**.
5. Wejdź w **Settings** → **Pages**. W polu *Branch* wybierz `main` i folder `/ (root)`, potem kliknij **Save**.
6. Odczekaj 1–2 minuty. Gra będzie pod adresem `https://TWOJA-NAZWA.github.io/quiz/`.

## Jak grać

1. Otwórz adres gry na komputerze podłączonym do TV lub rzutnika.
2. Goście skanują kod QR, wpisują nick i pojawiają się na liście.
3. Zaznacz typy pytań, które chcesz w grze, i kliknij **Start**.
4. Klawisz **Spacja** przechodzi dalej: pokazuje odpowiedź, ranking i następne pytanie.
   Po każdej zmianie ekranu przyciski są przez chwilę zablokowane (pasek na przycisku), żeby nie pominąć niczego przypadkiem.
5. Przycisk **„Zagraj jeszcze raz”** jest w lewym górnym rogu ekranu końcowego.

Punkty: za dobrą odpowiedź od 500 do 1000 pkt. Im szybciej, tym więcej.

## Zmiana pytań

Edytuj plik `questions.js`, np. na GitHubie: kliknij plik, potem ikonę ołówka i **Commit changes**. Opis formatu jest na górze pliku.
Uwaga: w quizie numer poprawnej odpowiedzi `correct` liczy się **od 0**, czyli pierwsza odpowiedź to 0.

## Wskazówki na imprezę

- Najpewniej działa, gdy wszyscy są w **tym samym Wi-Fi** co komputer prowadzącego.
- **Nie odświeżaj** strony prowadzącego w trakcie gry, bo pokój zniknie.
- Jeśli telefon gracza się rozłączy (np. wygasi ekran), sam połączy się ponownie i punkty zostaną.
- Potrzebny jest internet: do pierwszego połączenia używany jest darmowy serwer PeerJS.
