// Ironing page rules that need no browser: how a queue task is shown, labels and error messages.
// ironing.js uses these; the unit tests run this file on its own.
// The server is always the authority. The temperature and the care notes come from the backend
// (FabricCare wrapped by the SteamDecorator and LowHeatDecorator); these rules only decide how
// they are shown and what to tell the person when something goes wrong.
(function () {
  const EMPTY_TITLE = 'Nothing to iron right now';
  const EMPTY_BODY = 'Clothes that need ironing appear here after a wash.';
  const EMPTY_MESSAGE = EMPTY_TITLE + '. ' + EMPTY_BODY;
  const NO_NOTES = 'No special care needed';

  // A number alone is hard to judge, so each temperature also gets a heat level.
  const LOW_MAX = 110;
  const MEDIUM_MAX = 150;
  function heatLevel(temperature) {
    if (temperature <= LOW_MAX) return 'Low heat';
    if (temperature <= MEDIUM_MAX) return 'Medium heat';
    return 'High heat';
  }

  // The three settings with the temperatures they cover, for the guide on the empty page.
  function heatGuide() {
    return [
      { label: 'Low heat', dots: 1, range: 'Up to ' + temperatureLabel(LOW_MAX) },
      { label: 'Medium heat', dots: 2, range: LOW_MAX + 1 + ' to ' + temperatureLabel(MEDIUM_MAX) },
      { label: 'High heat', dots: 3, range: 'Above ' + temperatureLabel(MEDIUM_MAX) },
    ];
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
      category: item.category,
      photoUrl: item.photoUrl,
      temperature: temperatureLabel(task.temperature),
      heat: heatLevel(task.temperature),
      notes: task.notes.length > 0 ? task.notes.slice() : [NO_NOTES],
    };
  }

  // The iron heats up as you work, so the queue is grouped low, medium, high and each group is
  // listed in that order. The levels are the same ones heatLevel uses.
  const HEAT_GROUPS = [
    { level: 'low', label: 'Low heat', dots: 1 },
    { level: 'medium', label: 'Medium heat', dots: 2 },
    { level: 'high', label: 'High heat', dots: 3 },
  ];

  function itemCount(count) {
    return count + (count === 1 ? ' item' : ' items');
  }

  function temperatureRange(low, high) {
    return low === high ? temperatureLabel(low) : low + ' to ' + temperatureLabel(high);
  }

  // Returns the groups that have items, each with the task views sorted cooler first, then by name.
  function groupByHeat(tasks) {
    const groups = [];
    for (const group of HEAT_GROUPS) {
      const members = tasks
        .filter((task) => heatLevel(task.temperature) === group.label)
        .sort((a, b) => a.temperature - b.temperature || a.item.name.localeCompare(b.item.name));
      if (members.length === 0) continue;
      const temperatures = members.map((task) => task.temperature);
      groups.push({
        level: group.level,
        label: group.label,
        dots: group.dots,
        range: temperatureRange(Math.min(...temperatures), Math.max(...temperatures)),
        count: members.length,
        countLabel: itemCount(members.length),
        tasks: members.map(describeTask),
      });
    }
    return groups;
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
    EMPTY_TITLE,
    EMPTY_BODY,
    EMPTY_MESSAGE,
    heatGuide,
    heatLevel,
    temperatureLabel,
    describeTask,
    groupByHeat,
    queueSummary,
    ironedMessage,
    describeError,
    refreshAfter,
  };
})();
