export type Product = {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly price: number;
};

export const products = [
  { id: '101', name: 'A5 field notebook', category: 'Paper goods', description: 'Lay-flat pages for notes, lists, and sketches.', price: 499 },
  { id: '102', name: 'Canvas market tote', category: 'Accessories', description: 'A roomy everyday bag in heavyweight cotton.', price: 799 },
  { id: '103', name: 'Stoneware cup', category: 'Home goods', description: 'A hand-glazed cup sized for a morning pour.', price: 649 }
] satisfies readonly Product[];

export const currency = 'INR';
const cartKey = 'fieldshop.cart';
const priceFormatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 });

export type Cart = Record<string, number>;

export function formatPrice(price: number): string {
  return priceFormatter.format(price);
}

export function loadCart(): Cart {
  try {
    const stored = JSON.parse(localStorage.getItem(cartKey) ?? '{}') as Cart | null;
    return Object.fromEntries(products.flatMap<[string, number]>(({ id }) => {
      const quantity = stored?.[id];
      return typeof quantity === 'number' && Number.isInteger(quantity) && quantity > 0 && quantity <= 99
        ? [[id, quantity]] : [];
    }));
  } catch {
    return {};
  }
}

export function saveCart(cart: Cart): void {
  try {
    localStorage.setItem(cartKey, JSON.stringify(cart));
  } catch {
    // The current view still works when browser storage is unavailable.
  }
}

export function cartItems(cart: Cart) {
  return products.flatMap((product) => (cart[product.id] ?? 0) > 0
    ? [{ product, quantity: cart[product.id] }]
    : []);
}

export function itemProperties(product: Product, quantity = 1) {
  return {
    item_id: product.id,
    item_name: product.name,
    item_category: product.category,
    price: product.price,
    quantity
  };
}
