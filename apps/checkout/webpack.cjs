const createWebpackConfig = require('@analytics-demo/angular-demo/webpack');

module.exports = createWebpackConfig({
  project: __dirname,
  name: 'fieldshopCheckout',
  exposes: { './Page': './src/page.ts' },
});
