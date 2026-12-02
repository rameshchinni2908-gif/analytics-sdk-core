// Let Webpack initialize the shared scope before the app imports Angular or the SDK.
import('./bootstrap').then(({ default: bootstrap }) => bootstrap).catch((error: unknown) => {
  console.error('Unable to start Fieldshop.', error);
  document.querySelector('fieldshop-products')?.replaceChildren('Fieldshop could not start. Try refreshing the page.');
});
