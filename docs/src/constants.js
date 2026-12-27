// Edit these lists to match your state. The front end (src/lib.js) must list the same names, spelled the same way.
export const CATEGORIES = ["Fashion", "Food", "Electronics", "Beauty", "Home & living", "Phones", "Services", "Other"];
// The 8 local government areas of Bayelsa.
export const TOWNS = ["Brass", "Ekeremor", "Kolokuma/Opokuma", "Nembe", "Ogbia", "Sagbama", "Southern Ijaw", "Yenagoa"];
export const CONDITIONS = ["new", "used", "na"]; // "na" is for food and services
export const PRICE_TYPES = ["fixed", "negotiable"];
export const DELIVERY = ["pickup", "delivery", "both"];
export const SUBCATEGORIES = {
  Fashion: ["Men's wear", "Women's wear", "Children's wear", "Shoes", "Bags", "Jewellery & watches", "Other fashion"],
  Food: ["Cooked food", "Raw foodstuff", "Fish & meat", "Snacks & pastries", "Drinks", "Other food"],
  Electronics: ["TVs & audio", "Laptops & computers", "Accessories", "Generators & solar", "Other electronics"],
  Beauty: ["Hair", "Skincare", "Make-up", "Fragrances", "Other beauty"],
  "Home & living": ["Furniture", "Kitchen", "Appliances", "Bedding & decor", "Other home"],
  Phones: ["Mobile phones", "Tablets", "Smart watches", "Phone accessories"],
  Services: ["Repairs", "Tailoring", "Catering & events", "Cleaning", "Tech & printing", "Other services"],
  Other: [],
};
// What a person can pick on the support form. Keep the same list in the front end (src/pages/Support.jsx).
export const SUPPORT_TOPICS = ["Account or login", "Buying", "Selling", "Report a seller or product", "Something else"];
