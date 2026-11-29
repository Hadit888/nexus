const decisions = {
  hold: 'Utrzymaj pozycję',
  rerange: 'Zmień zakres',
  'switch-pool': 'Zmień pulę na Base',
  migrate: 'Przenieś pozycję na Solanę',
};
const reasons = {
  'advantage-above-minimum': 'Przewaga po kosztach przekracza wymagany próg.',
  'insufficient-advantage': 'Po kosztach przewaga ruchu jest poniżej wymaganego progu lub mu równa.',
  'stale-market': 'Dane rynku utraciły aktualność.',
  'expired-quote': 'Wycena transferu wygasła.',
  'risk-limit': 'Ruch przekracza ustawiony limit.',
};
const usd = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'USD' });
const rotationElement = id => document.getElementById('hlb-rotation-' + id);
const scenarioButtons = [document.getElementById('hlb-rotation'), rotationElement('costly')];
for (const button of scenarioButtons) {
  button.addEventListener('click', async () => {
    for (const control of scenarioButtons) control.disabled = true;
    const status = rotationElement('status');
    rotationElement('results').hidden = true;
    status.textContent = 'Obliczam decyzję…';
    try {
      const response = await fetch('/api/hlb/rotation?scenario=' + button.dataset.scenario);
      if (!response.ok) throw Error('rotation request failed');
      const result = await response.json();
      if (result.provenance !== 'fixture' || result.mode !== 'paper' || !decisions[result.decision] ||
          !reasons[result.reason] || result.candidates.length !== 4 ||
          ![result.balanceUsd, result.totalCostUsd, result.endingValueUsd].every(Number.isFinite)) {
        throw Error('invalid paper scenario');
      }
      const rows = result.candidates.map(candidate => {
        const row = document.createElement('tr');
        for (const value of [decisions[candidate.decision], ...[candidate.costUsd, candidate.netReturnUsd,
          candidate.advantageUsd].map(amount => usd.format(amount))]) {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.appendChild(cell);
        }
        return row;
      });
      rotationElement('candidates').replaceChildren(...rows);
      status.textContent = decisions[result.decision] + '. ' + reasons[result.reason];
      rotationElement('balance').textContent = 'Kapitał po decyzji: ' + usd.format(result.balanceUsd) +
        ' · ' + result.capitalLocation + '. Koszt wykonania: ' + usd.format(result.totalCostUsd) +
        '. Prognozowana wartość po ' + result.horizonDays + ' dniach: ' + usd.format(result.endingValueUsd) + '.';
      rotationElement('results').hidden = false;
    } catch {
      status.textContent = 'Nie udało się obliczyć scenariusza. Spróbuj ponownie.';
    } finally {
      for (const control of scenarioButtons) control.disabled = false;
    }
  });
}
