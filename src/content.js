// The page markup is the single source for what the worlds display.
export const projects = () => [...document.querySelectorAll('main [data-project]')].map((n) => ({ id: n.id, name: n.dataset.project }));
export const skills = () => [...document.querySelectorAll('#skills li')].map((n) => n.textContent);
export const ROLES = ['c1', 'c2', 'c3', 'c4', 'c5'];
