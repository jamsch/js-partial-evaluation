async function fetchValue() {
  return new Promise((resolve) => setTimeout(() => resolve(7), 1));
}

const v = 7;
