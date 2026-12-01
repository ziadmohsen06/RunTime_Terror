// Ironing page rules that need no browser: how a queue task is shown, labels and error messages.
// ironing.js uses these; the unit tests run this file on its own.
// The server is always the authority. The temperature and the care notes come from the backend
// (FabricCare wrapped by the SteamDecorator and LowHeatDecorator); these rules only decide how
// they are shown and what to tell the person when something goes wrong.
(function () {
  const EMPTY_MESSAGE = 'Nothing to iron right now. Clothes that need ironing appear here after a wash.';
  const NO_NOTES = 'No special care needed';

  // A number alone is hard to judge, so each temperature also gets a heat level.
  function heatLevel(temperature) {
    if (temperature <= 110) return 'Low heat';
    if (temperature <= 150) return 'Medium heat';
    return 'High heat';
  }

  function temperatureLabel(temperature) {
    return temperature + ' °C';
  }

  // task = { item, temperature, notes } as GET /ironing sends it. Returns plain text for the card.
  function describeTask(task) {
    const item = task.item;
    return {
      id: item.id,
      name: item.name,
      details: [item.category, item.color, item.fabric].join(', '),
      temperature: temperatureLabel(task.temperature),
      heat: heatLevel(task.temperature),
      notes: task.notes.length > 0 ? task.notes.slice() : [NO_NOTES],
    };
  }

  function queueSummary(count) {
    if (count === 0) return 'Nothing is waiting to be ironed.';
    return count + (count === 1 ? ' item waiting' : ' items waiting');
  }

  function ironedMessage(name) {
    return name + ' is ironed and back in your closet.';
  }

  function sentence(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return '';
    return /[.!?]$/.test(trimmed) ? trimmed : trimmed + '.';
  }

  // The API answers { error: { message } }. People never see that JSON: every status becomes a
  // plain sentence. action is what the person was doing: 'load' | 'mark'.
  function describeError(status, serverMessage, action) {
    if (!status) return 'Could not reach the server. Check your connection and try again.';
    switch (status) {
      case 400:
        return sentence(serverMessage) || 'That request was not valid. Please refresh the page and try again.';
      case 401:
        return 'Your session has expired. Sending you to the login page...';
      case 403:
        return 'You can only iron your own clothes.';
      case 404:
        return action === 'load'
          ? 'The ironing list could not be found. Please try again later.'
          : 'That item no longer exists. The list has been refreshed.';
      case 409:
        return 'That item is not waiting to be ironed any more. It may already be ironed. The list has been refreshed.';
      default:
        return 'Something went wrong on the server (error ' + status + '). Please try again.';
    }
  }

  // 404 and 409 mean the list on the screen is out of date, so the page loads it again.
  function refreshAfter(status) {
    return status === 404 || status === 409;
  }

  window.IroningLogic = {
    EMPTY_MESSAGE,
    heatLevel,
    temperatureLabel,
    describeTask,
    queueSummary,
    ironedMessage,
    describeError,
    refreshAfter,
  };
})();
