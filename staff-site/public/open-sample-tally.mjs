// The homepage goes straight to the version-checked launcher.
// Preserve an invitation fragment locally; never send it in a request query.
const destination='/tally-update.html'+location.hash;
document.getElementById('continue').href=destination;
location.replace(destination);
