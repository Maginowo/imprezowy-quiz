/*
  PYTANIA – edytuj ten plik! Pamiętaj o przecinku między pytaniami.
  Każde pytanie może mieć własny czas:  time: 30  (sekundy)

  QUIZ – 2–4 odpowiedzi, "correct" = numer poprawnej, liczone OD ZERA (pierwsza = 0)
    { type: "quiz", q: "Pytanie?", answers: ["A", "B", "C", "D"], correct: 2 }

  PRAWDA / FAŁSZ – "correct" = true albo false
    { type: "tf", q: "Stwierdzenie.", correct: true }

  WPISZ ODPOWIEDŹ – gracz wpisuje tekst. "accept" = lista zaliczanych odpowiedzi.
  Wielkość liter, polskie znaki i kropki nie mają znaczenia ("lodz" = "Łódź").
    { type: "type", q: "Stolica Kanady?", accept: ["Ottawa"] }

  SUWAK – gracz wybiera liczbę z zakresu min–max.
  "margin" = tolerancja (np. 10 → zalicza od 196 do 216). Im bliżej, tym więcej punktów.
    { type: "slider", q: "Ile kości ma dorosły człowiek?", min: 100, max: 300, correct: 206, margin: 10, unit: "" }
    (opcjonalnie step: 0.5 – krok suwaka)

  UKŁADANKA – wpisz elementy W POPRAWNEJ KOLEJNOŚCI (2–6). Gra sama je pomiesza.
    { type: "order", q: "Ułóż od najmniejszego", items: ["Pierwszy", "Drugi", "Trzeci", "Czwarty"] }

  CHMURA SŁÓW – bez punktów. Te same słowa od różnych osób rosną.
  "max" = ile słów może wysłać jedna osoba (1–5).
    { type: "cloud", q: "Jednym słowem: jak się czujesz?", max: 1 }

  PYTANIE OTWARTE – wszyscy piszą odpowiedź. Potem, zależnie od "mode":
    mode: "vote"  – gracze głosują na najlepszą (nie na swoją), 200 pkt za głos. "voteTime" = czas na głosowanie.
    mode: "host"  – prowadzący klika najlepszą (albo kilka), wybrani dostają 1000 pkt.
    mode: "judge" – pytanie z poprawną odpowiedzią: prowadzący zaznacza poprawne, za szybkość jak w quizie.
                    "answer" = wzorcowa odpowiedź, "accept" = te zostaną zaznaczone automatycznie.
    { type: "open", q: "Wymyśl nazwę dla naszej imprezy", mode: "vote" }
    { type: "open", q: "Najlepszy tekst na toast?", mode: "host" }
    { type: "open", q: "Kto odkrył penicylinę?", mode: "judge", answer: "Alexander Fleming", accept: ["Fleming", "Alexander Fleming"] }

  ANKIETA – bez punktów, wyniki jako wykres.
    who: "guests"  = opcjami są imiona z listy imprezowiczów (guests niżej),
    who: "players" = opcjami są nicki graczy.
    { type: "poll", q: "Kto z nas najpewniej spóźni się na własny ślub?", who: "guests" }
    { type: "poll", q: "Co zamawiamy?", answers: ["Pizza", "Sushi", "Kebab"] }

  OPCJE DLA KAŻDEGO PYTANIA:
    time: 30          – sekundy na odpowiedź
    read: 4           – sekundy na przeczytanie pytania przed pokazaniem odpowiedzi (0 = od razu)
    double: true      – ⭐ podwójne punkty
    image: "img/zdjecie.jpg"  – zdjęcie (plik wrzucony do folderu img w repozytorium albo pełny link https://…)

  Pytania można też edytować w przeglądarce: przycisk „✏️ Edytuj pytania” w lobby.
*/
window.QUIZ = {
  title: "Imprezowy Quiz 🎉",

  // domyślne czasy (sekundy) dla typów – można nadpisać w pojedynczym pytaniu przez time: ...
  times: { quiz: 20, tf: 15, type: 30, slider: 25, order: 40, poll: 20, cloud: 40, open: 60, vote: 30 },
  readTime: 4,   // sekundy na przeczytanie pytania (odliczanie 3-2-1 przed odpowiedziami)

  // lista imprezowiczów – opcje w ankietach "Kto z nas…?" (who: "guests")
  guests: [
    "Ola", "Asia", "Dominik", "Filip", "Kacper", "Kasia", "Krystian", "Krzyś", "Mateusz",
    "Matylda", "Mieszko", "Nadia", "Patryk", "Piotr", "Seweryn", "Stefan", "Tosia", "Wiktoria",
  ],

  questions: [
    // ---------- QUIZ ----------
    { type: "quiz", q: "Jaka jest stolica Australii?", answers: ["Sydney", "Melbourne", "Canberra", "Perth"], correct: 2 },
    { type: "quiz", q: "Ile nóg ma pająk?", answers: ["8", "6", "10", "12"], correct: 0 },
    { type: "quiz", q: "Która planeta jest największa w Układzie Słonecznym?", answers: ["Saturn", "Jowisz", "Neptun", "Uran"], correct: 1 },
    { type: "quiz", q: "W którym roku Polska wstąpiła do Unii Europejskiej?", answers: ["1999", "2007", "2010", "2004"], correct: 3 },
    { type: "quiz", q: "Kto namalował „Mona Lisę”?", answers: ["Michał Anioł", "Leonardo da Vinci", "Rafael", "Rembrandt"], correct: 1 },
    { type: "quiz", q: "Najdłuższa rzeka w Polsce to…", answers: ["Odra", "Warta", "Wisła", "Bug"], correct: 2, double: true },
    { type: "quiz", q: "Który pierwiastek ma symbol „Fe”?", answers: ["Żelazo", "Fluor", "Fosfor", "Srebro"], correct: 0 },

    // ---------- PRAWDA / FAŁSZ ----------
    { type: "tf", q: "Pomidor jest botanicznie owocem.", correct: true },
    { type: "tf", q: "Wielki Mur Chiński widać gołym okiem z Księżyca.", correct: false },
    { type: "tf", q: "Ośmiornica ma trzy serca.", correct: true },
    { type: "tf", q: "Mount Everest to najwyższy szczyt Europy.", correct: false },
    { type: "tf", q: "Miód może nie zepsuć się przez tysiące lat.", correct: true },
    { type: "tf", q: "Złota rybka pamięta tylko ostatnie 3 sekundy.", correct: false },

    // ---------- WPISZ ODPOWIEDŹ ----------
    { type: "type", q: "Jak nazywa się najwyższy szczyt Polski?", accept: ["Rysy"] },
    { type: "type", q: "Jaka jest stolica Kanady?", accept: ["Ottawa"] },
    { type: "type", q: "Jakie zwierzę jest symbolem Warszawy (z herbu)?", accept: ["Syrenka", "Syrena", "Warszawska syrenka"] },

    // ---------- SUWAK ----------
    { type: "slider", q: "Ile kości ma dorosły człowiek?", min: 100, max: 300, correct: 206, margin: 10 },
    { type: "slider", q: "W którym roku człowiek pierwszy raz stanął na Księżycu?", min: 1940, max: 2000, correct: 1969, margin: 3 },

    // ---------- UKŁADANKA ----------
    { type: "order", q: "Ułóż planety od najbliższej Słońcu", items: ["Merkury", "Wenus", "Ziemia", "Mars"] },
    { type: "order", q: "Ułóż miasta od najmniejszej liczby mieszkańców", items: ["Gdańsk", "Wrocław", "Kraków", "Warszawa"] },

    // ---------- CHMURA SŁÓW ----------
    { type: "cloud", q: "Jednym słowem: jak się dziś czujesz?", max: 1 },
    { type: "cloud", q: "Z czym kojarzy Ci się dobra impreza? (do 3 słów)", max: 3 },

    // ---------- ANKIETA ----------
    { type: "poll", q: "Kto z nas najpewniej spóźni się na własny ślub? 💍", who: "guests" },
    { type: "poll", q: "Kto z nas pierwszy zaśnie na tej imprezie? 😴", who: "guests" },
    { type: "poll", q: "Co zamawiamy na następną imprezę?", answers: ["Pizza 🍕", "Sushi 🍣", "Kebab 🥙", "Burgery 🍔"] },

    // ---------- PYTANIE OTWARTE ----------
    { type: "open", q: "Wymyśl najlepszą nazwę dla naszej imprezy 🎉", mode: "vote" },
    { type: "open", q: "Dokończ zdanie: Najgorszy prezent urodzinowy to…", mode: "vote" },
    { type: "open", q: "Wymyśl najlepszy toast na dziś 🥂", mode: "host" },
    { type: "open", q: "Kto napisał „Pana Tadeusza”?", mode: "judge", answer: "Adam Mickiewicz", accept: ["Mickiewicz", "Adam Mickiewicz"] },
  ],
};
