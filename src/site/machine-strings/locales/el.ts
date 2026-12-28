import type { MachineStrings } from '../types.js';

/** Greek. */
export const el: MachineStrings = {
	locale: 'el',
	maker: 'Δημιουργός: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Πλατφόρμες: {platforms}',
	platformMinimum: '{platform} ({os} ή νεότερη έκδοση)',
	listSeparator: ', ',
	price: 'Τιμή: {model}',
	priceList: 'Τιμή: {model}. {prices}',
	status: 'Κατάσταση: {status}',
	statusReleased: 'κυκλοφορεί',
	statusNearRelease: 'λίγο πριν από την κυκλοφορία, δεν διατίθεται ακόμη για λήψη',
	statusInDevelopment: 'υπό ανάπτυξη, δεν διατίθεται ακόμη',
	productPage: 'Σελίδα προϊόντος: {url}',
	privacyPolicy: 'Πολιτική απορρήτου: {url}',
	appStore: 'App Store: {url}',
	licence: 'Άδεια χρήσης: {name}, {url}',
	documentation: {
		one: 'Τεκμηρίωση: έκδοση {version}, τελευταία ενημέρωση {date}, {count} σελίδα',
		other: 'Τεκμηρίωση: έκδοση {version}, τελευταία ενημέρωση {date}, {count} σελίδες',
	},
	fullTextName: 'Πλήρες κείμενο',
	fullTextNote: 'Όλες οι σελίδες αυτής της τεκμηρίωσης σε ένα αρχείο, με τη σειρά ανάγνωσης.',
	mcpName: 'Διακομιστής MCP',
	mcpNote:
		'Ένας πράκτορας τεχνητής νοημοσύνης μπορεί να κάνει αναζήτηση σε αυτήν την τεκμηρίωση και να τη διαβάσει μέσω MCP Streamable HTTP, χωρίς σύνδεση σε λογαριασμό.',
	searchName: 'Αναζήτηση',
	searchNote: 'Η ίδια αναζήτηση σε μορφή JSON. Γράψτε τις λέξεις αναζήτησης μετά το q=.',
	licenceNote: 'Η άδεια χρήσης με την οποία δημοσιεύεται αυτή η τεκμηρίωση.',
	fullTitle: 'Τεκμηρίωση του {product}, πλήρες κείμενο',
	fullIntro:
		'Όλες οι σελίδες της τεκμηρίωσης του {product} σε ένα αρχείο, με τη σειρά ανάγνωσης. Κάθε σελίδα αρχίζει με ένα μπλοκ ανάμεσα σε δύο γραμμές με τρία ενωτικά η καθεμία. Το μπλοκ περιέχει τον τίτλο, την περιγραφή, τη διεύθυνση ιστού και τη διεύθυνση Markdown της σελίδας, καθώς και την ημερομηνία της τελευταίας ενημέρωσής της.',
	fullDocumentation: {
		one: 'Τεκμηρίωση: έκδοση {version}, δημιουργήθηκε με βάση το commit {commit} της {date}, {count} σελίδα',
		other:
			'Τεκμηρίωση: έκδοση {version}, δημιουργήθηκε με βάση το commit {commit} της {date}, {count} σελίδες',
	},
	fullLanguage: 'Γλώσσα: {languages}',
	fullIndex: 'Ευρετήριο: {url}',
};
