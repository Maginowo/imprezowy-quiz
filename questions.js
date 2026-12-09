/*
  PYTANIA DO QUIZU – edytuj ten plik!

  Typ "quiz": 2–4 odpowiedzi, "correct" = numer poprawnej (liczone od 0!)
      { type: "quiz", q: "Pytanie?", answers: ["A", "B", "C", "D"], correct: 2 }

  Typ "tf" (prawda/fałsz): "correct" = true albo false
      { type: "tf", q: "Stwierdzenie.", correct: true }

  Opcjonalnie dla każdego pytania: time: 30  (sekundy na odpowiedź)
  Pamiętaj o przecinku między pytaniami.
*/
window.QUIZ = {
  title: "Imprezowy Quiz 🎉",
  quizTime: 20,   // domyślny czas na pytanie quizowe (sekundy)
  tfTime: 15,     // domyślny czas na prawda/fałsz (sekundy)

  questions: [
    // ---------- QUIZ ----------
    { type: "quiz", q: "Jaka jest stolica Australii?", answers: ["Sydney", "Melbourne", "Canberra", "Perth"], correct: 2 },
    { type: "quiz", q: "Ile nóg ma pająk?", answers: ["8", "6", "10", "12"], correct: 0 },
    { type: "quiz", q: "Która planeta jest największa w Układzie Słonecznym?", answers: ["Saturn", "Jowisz", "Neptun", "Uran"], correct: 1 },
    { type: "quiz", q: "W którym roku Polska wstąpiła do Unii Europejskiej?", answers: ["1999", "2007", "2010", "2004"], correct: 3 },
    { type: "quiz", q: "Kto namalował „Mona Lisę”?", answers: ["Michał Anioł", "Leonardo da Vinci", "Rafael", "Rembrandt"], correct: 1 },
    { type: "quiz", q: "Najdłuższa rzeka w Polsce to…", answers: ["Odra", "Warta", "Wisła", "Bug"], correct: 2 },
    { type: "quiz", q: "Który pierwiastek ma symbol „Fe”?", answers: ["Żelazo", "Fluor", "Fosfor", "Srebro"], correct: 0 },

    // ---------- PRAWDA / FAŁSZ ----------
    { type: "tf", q: "Pomidor jest botanicznie owocem.", correct: true },
    { type: "tf", q: "Wielki Mur Chiński widać gołym okiem z Księżyca.", correct: false },
    { type: "tf", q: "Ośmiornica ma trzy serca.", correct: true },
    { type: "tf", q: "Mount Everest to najwyższy szczyt Europy.", correct: false },
    { type: "tf", q: "Miód może nie zepsuć się przez tysiące lat.", correct: true },
    { type: "tf", q: "Złota rybka pamięta tylko ostatnie 3 sekundy.", correct: false },
  ],
};
