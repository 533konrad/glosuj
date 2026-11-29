// Jedyny plik do edycji przed wydarzeniem. Zmiana = edycja + `wrangler deploy`.
// The only file to edit before your event. Change it, then run `wrangler deploy`.

// Pytania. `id` musi być stałe (baza i CSV trzymają id pytania i numer opcji).
// multi: true = wielokrotny wybór. kontakt: numer opcji, po której telefon pokazuje pole kontaktu i zgodę.
// Questions. Keep `id` stable. multi: true = multiple choice. kontakt: option index that opens the contact form.
export const PYTANIA = [
  { id: 1, tekst: 'Skąd jesteś?', opcje: ['firma usługowa', 'produkcja', 'handel', 'sektor publiczny', 'inne'] },
  { id: 2, tekst: 'Ile osób w zespole?', opcje: ['sam', '2-5', '6-20', 'ponad 20'] },
  { id: 3, tekst: 'Z jakich narzędzi AI korzystasz w pracy?', multi: true, opcje: ['ChatGPT', 'Copilot', 'Gemini', 'Claude', 'żadnych'] },
  { id: 4, tekst: 'Co dalej?', opcje: ['materiały mailem', 'rozmowa 20 min'], kontakt: 1 },
];

// Informacja o danych pod polem kontaktu (RODO). Uzupełnij przed wydarzeniem: bez tego formularz kontaktu się nie pokaże.
// Privacy notice under the contact field (GDPR). Fill in before the event: the contact form stays hidden until you do.
export const PRYWATNOSC = {
  administrator: '',           // np. 'Jan Kowalski' albo 'Firma sp. z o.o.'
  email: '',                   // adres do usunięcia danych / for data deletion requests
  cel: 'kontakt w sprawie rozmowy 20 min',
  zgoda: 'Zgadzam się na kontakt w sprawie rozmowy.',
};

export const pytanie = (id) => PYTANIA.find((p) => p.id === id) || null;
