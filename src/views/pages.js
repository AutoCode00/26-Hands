const FAQ = [
  ['who can draw?', 'Anybody with MetaMask and a little BOT for the network fee. There is no other cost, no token and nothing to buy.'],
  ['how long do I have?', 'Thirty minutes from the moment you claim. If time runs out the slot opens for everybody. Your drawing stays in your browser, so you can claim again and carry on.'],
  ['why only one letter?', 'A wallet can draw one letter per set. That is how every finished set ends up with 26 different artists. When a set is full the next one opens at once.'],
  ['can I change my letter later?', 'No. Once it is added it stays. Take your time with the preview before you press the button.'],
  ['where is my letter kept?', 'The contract keeps your address, the name you typed, the time and a fingerprint of the drawing. The drawing is a small file of points and colours. The site checks it against the fingerprint every time.'],
  ['can a letter be removed?', 'A curator can reopen a slot in the set in progress if a drawing is hateful or is not a letter. The old fingerprint stays in the event history. In finished sets the site can only hide a letter.'],
  ['may I use the posters?', 'Yes, for personal use. Please leave the credits on, they belong to the people who drew the letters.'],
];
const PRIVACY = [
  ['what goes on the chain', 'Your wallet address, the name you type, the letter, the time and the fingerprint of your drawing. All of it is public and nobody can erase it, so do not type a name you want to keep private.'],
  ['what we store', 'The drawing itself, as points and colours. The drawing store sees your IP address while you upload, to limit how many uploads one visitor can send.'],
  ['what stays with you', 'Unfinished drawings are kept in your own browser. Clear your site data and they are gone.'],
  ['what we do not do', 'No accounts, no email, no ads, no tracking cookies.'],
  ['who else is involved', 'Reading the alphabet sends requests to the BOT Chain network. Your wallet has its own privacy policy.'],
];
const page = (title, list) => (root) => {
  root.innerHTML = `<section class="wrap page"><h1 class="title">${title}</h1><div class="table text">${list.map(([q, a]) => `<div class="qa"><h2>${q}</h2><p>${a}</p></div>`).join('')}</div></section>`;
};
export const faqView = page('questions', FAQ);
export const privacyView = page('privacy', PRIVACY);
