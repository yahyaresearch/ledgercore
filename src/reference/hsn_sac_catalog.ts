export interface HsnSacEntry {
  code: string;
  kind: 'HSN' | 'SAC';
  chapter: string;
  description: string;
  defaultGstRateBps: number; // basis points: 1800 = 18%
  unit: string;
  keywords?: string[];
}

export const HSN_SAC_CATALOG: HsnSacEntry[] = [
  // Chapter 01-04: Live Animals, Meat, Dairy, Eggs, Honey
  { code: '0101', kind: 'HSN', chapter: '01', description: 'Live horses, asses, mules and hinnies', defaultGstRateBps: 0, unit: 'NOS' },
  { code: '0102', kind: 'HSN', chapter: '01', description: 'Live bovine animals', defaultGstRateBps: 0, unit: 'NOS' },
  { code: '0105', kind: 'HSN', chapter: '01', description: 'Live poultry (fowls, ducks, geese, turkeys)', defaultGstRateBps: 0, unit: 'NOS' },
  { code: '0201', kind: 'HSN', chapter: '02', description: 'Meat of bovine animals, fresh or chilled', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0207', kind: 'HSN', chapter: '02', description: 'Meat and edible offal of poultry, fresh/chilled/frozen', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0302', kind: 'HSN', chapter: '03', description: 'Fish, fresh or chilled', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0306', kind: 'HSN', chapter: '03', description: 'Crustaceans, fresh, chilled or frozen', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0401', kind: 'HSN', chapter: '04', description: 'Milk and cream, not concentrated nor sweetened', defaultGstRateBps: 0, unit: 'LTR' },
  { code: '0402', kind: 'HSN', chapter: '04', description: 'Milk and cream, concentrated or sweetened (milk powder)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0403', kind: 'HSN', chapter: '04', description: 'Buttermilk, curdled milk, yogurt, kephir', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0405', kind: 'HSN', chapter: '04', description: 'Butter, ghee and other fats derived from milk', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '0406', kind: 'HSN', chapter: '04', description: 'Cheese and curd (paneer packaged)', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '0407', kind: 'HSN', chapter: '04', description: 'Birds eggs, in shell, fresh or preserved', defaultGstRateBps: 0, unit: 'NOS' },
  { code: '0409', kind: 'HSN', chapter: '04', description: 'Natural honey (branded/packaged)', defaultGstRateBps: 500, unit: 'KGS' },
  // Chapter 07-10: Vegetables, Fruits, Coffee, Tea, Spices, Cereals
  { code: '0701', kind: 'HSN', chapter: '07', description: 'Potatoes, fresh or chilled', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0702', kind: 'HSN', chapter: '07', description: 'Tomatoes, fresh or chilled', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0703', kind: 'HSN', chapter: '07', description: 'Onions, shallots, garlic, leeks, fresh or chilled', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0713', kind: 'HSN', chapter: '07', description: 'Dried leguminous vegetables (dal, pulses, lentils)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0801', kind: 'HSN', chapter: '08', description: 'Coconuts, Brazil nuts and cashew nuts', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0802', kind: 'HSN', chapter: '08', description: 'Other nuts (almonds, walnuts, pistachios)', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '0803', kind: 'HSN', chapter: '08', description: 'Bananas, including plantains, fresh or dried', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0804', kind: 'HSN', chapter: '08', description: 'Dates, figs, pineapples, avocados, mangoes', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0808', kind: 'HSN', chapter: '08', description: 'Apples, pears and quinces, fresh', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '0901', kind: 'HSN', chapter: '09', description: 'Coffee, roasted or unroasted', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0902', kind: 'HSN', chapter: '09', description: 'Tea, whether or not flavoured', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0904', kind: 'HSN', chapter: '09', description: 'Pepper, dried or crushed chillies', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '0910', kind: 'HSN', chapter: '09', description: 'Ginger, saffron, turmeric, thyme, curry spices', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '1001', kind: 'HSN', chapter: '10', description: 'Wheat and meslin', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '1005', kind: 'HSN', chapter: '10', description: 'Maize (corn)', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '1006', kind: 'HSN', chapter: '10', description: 'Rice (pre-packaged and labelled)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '1008', kind: 'HSN', chapter: '10', description: 'Buckwheat, millet, canary seed, jowar, bajra', defaultGstRateBps: 0, unit: 'KGS' },
  // Chapter 11-22: Milling, Oils, Sugar, Processed Food, Beverages
  { code: '1101', kind: 'HSN', chapter: '11', description: 'Wheat or meslin flour (atta, maida)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '1102', kind: 'HSN', chapter: '11', description: 'Cereal flours other than wheat (rice, maize flour)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '1106', kind: 'HSN', chapter: '11', description: 'Flour, meal and powder of dried leguminous vegetables (besan)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '1507', kind: 'HSN', chapter: '15', description: 'Soya-bean oil and its fractions', defaultGstRateBps: 500, unit: 'LTR' },
  { code: '1508', kind: 'HSN', chapter: '15', description: 'Ground-nut oil and its fractions', defaultGstRateBps: 500, unit: 'LTR' },
  { code: '1511', kind: 'HSN', chapter: '15', description: 'Palm oil and its fractions', defaultGstRateBps: 500, unit: 'LTR' },
  { code: '1512', kind: 'HSN', chapter: '15', description: 'Sunflower-seed, safflower or cotton-seed oil', defaultGstRateBps: 500, unit: 'LTR' },
  { code: '1514', kind: 'HSN', chapter: '15', description: 'Rape, colza or mustard oil', defaultGstRateBps: 500, unit: 'LTR' },
  { code: '1701', kind: 'HSN', chapter: '17', description: 'Cane or beet sugar and chemically pure sucrose', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '1704', kind: 'HSN', chapter: '17', description: 'Sugar confectionery (including white chocolate)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '1806', kind: 'HSN', chapter: '18', description: 'Chocolate and other food preparations containing cocoa', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '1901', kind: 'HSN', chapter: '19', description: 'Malt extract; infant food preparations', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '1902', kind: 'HSN', chapter: '19', description: 'Pasta, noodles, macaroni, vermicelli', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '1904', kind: 'HSN', chapter: '19', description: 'Prepared foods from swelling or roasting cereals (cornflakes)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '1905', kind: 'HSN', chapter: '19', description: 'Bread, pastry, cakes, biscuits and bakery wares', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2009', kind: 'HSN', chapter: '20', description: 'Fruit juices and vegetable juices, unfermented', defaultGstRateBps: 1200, unit: 'LTR' },
  { code: '2101', kind: 'HSN', chapter: '21', description: 'Extracts, essences and concentrates of coffee or tea', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2103', kind: 'HSN', chapter: '21', description: 'Sauces, mixed condiments, mustard, ketchup', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '2105', kind: 'HSN', chapter: '21', description: 'Ice cream and other edible ice', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2106', kind: 'HSN', chapter: '21', description: 'Food preparations not elsewhere specified (namkeen, snacks)', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '2201', kind: 'HSN', chapter: '22', description: 'Mineral waters and aerated waters, unsweetened', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2202', kind: 'HSN', chapter: '22', description: 'Waters with added sugar/flavour, soft drinks', defaultGstRateBps: 2800, unit: 'LTR' },
  // Chapter 25-27: Mineral Products, Cement, Fuels
  { code: '2501', kind: 'HSN', chapter: '25', description: 'Salt (including table salt and denatured salt)', defaultGstRateBps: 0, unit: 'KGS' },
  { code: '2515', kind: 'HSN', chapter: '25', description: 'Marble, travertine, ecaussine and calcareous building stone', defaultGstRateBps: 1200, unit: 'SQM' },
  { code: '2516', kind: 'HSN', chapter: '25', description: 'Granite, porphyry, basalt, sandstone', defaultGstRateBps: 1200, unit: 'SQM' },
  { code: '2523', kind: 'HSN', chapter: '25', description: 'Portland cement, aluminous cement, slag cement', defaultGstRateBps: 2800, unit: 'MTS' },
  { code: '2701', kind: 'HSN', chapter: '27', description: 'Coal; briquettes, ovoids and solid fuels from coal', defaultGstRateBps: 500, unit: 'MTS' },
  { code: '2710', kind: 'HSN', chapter: '27', description: 'Petroleum oils (lubricants, greases, naphtha)', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2711', kind: 'HSN', chapter: '27', description: 'Liquefied petroleum gas (LPG) domestic/commercial', defaultGstRateBps: 500, unit: 'KGS' },
  // Chapter 28-38: Chemicals, Pharma, Fertilizers, Paints, Cosmetics, Soaps
  { code: '3002', kind: 'HSN', chapter: '30', description: 'Human blood; vaccines, toxins, cultures', defaultGstRateBps: 500, unit: 'NOS' },
  { code: '3003', kind: 'HSN', chapter: '30', description: 'Medicaments (not put up in measured doses)', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '3004', kind: 'HSN', chapter: '30', description: 'Medicaments in measured doses or retail packing', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '3005', kind: 'HSN', chapter: '30', description: 'Wadding, gauze, bandages and surgical dressings', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '3006', kind: 'HSN', chapter: '30', description: 'Pharmaceutical goods (first-aid kits, surgical sutures)', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '3102', kind: 'HSN', chapter: '31', description: 'Mineral or chemical fertilizers, nitrogenous (urea)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '3105', kind: 'HSN', chapter: '31', description: 'NPK fertilizers and mixed fertilizers', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '3208', kind: 'HSN', chapter: '32', description: 'Paints and varnishes based on synthetic polymers', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3209', kind: 'HSN', chapter: '32', description: 'Paints and varnishes dissolved in aqueous medium (emulsion)', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3214', kind: 'HSN', chapter: '32', description: 'Glaziers putty, resin cements, caulking compounds', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3215', kind: 'HSN', chapter: '32', description: 'Printing ink, writing or drawing ink', defaultGstRateBps: 1200, unit: 'LTR' },
  { code: '3303', kind: 'HSN', chapter: '33', description: 'Perfumes and toilet waters', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3304', kind: 'HSN', chapter: '33', description: 'Beauty or make-up preparations and skincare', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3305', kind: 'HSN', chapter: '33', description: 'Preparations for use on the hair (shampoo, hair oil)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3306', kind: 'HSN', chapter: '33', description: 'Preparations for oral or dental hygiene (toothpaste)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3307', kind: 'HSN', chapter: '33', description: 'Shaving preparations, deodorants, room fresheners', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3401', kind: 'HSN', chapter: '34', description: 'Soap; organic surface-active products for washing', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3402', kind: 'HSN', chapter: '34', description: 'Washing preparations and cleaning detergents', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3405', kind: 'HSN', chapter: '34', description: 'Polishes and creams for footwear, furniture, metal', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3506', kind: 'HSN', chapter: '35', description: 'Prepared glues and other prepared adhesives', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3808', kind: 'HSN', chapter: '38', description: 'Insecticides, fungicides, herbicides, disinfectants', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3822', kind: 'HSN', chapter: '38', description: 'Diagnostic or laboratory reagents on a backing', defaultGstRateBps: 1200, unit: 'NOS' },
  // Chapter 39-40: Plastics & Rubber
  { code: '3917', kind: 'HSN', chapter: '39', description: 'Tubes, pipes and hoses of plastics (PVC, HDPE)', defaultGstRateBps: 1800, unit: 'MTR' },
  { code: '3919', kind: 'HSN', chapter: '39', description: 'Self-adhesive plates, sheets, film, tape of plastics', defaultGstRateBps: 1800, unit: 'ROL' },
  { code: '3920', kind: 'HSN', chapter: '39', description: 'Other plates, sheets, film, foil of plastics', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3923', kind: 'HSN', chapter: '39', description: 'Plastic packing goods (boxes, crates, bottles, bags)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3924', kind: 'HSN', chapter: '39', description: 'Tableware, kitchenware and household plastic articles', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3925', kind: 'HSN', chapter: '39', description: 'Builders ware of plastics (doors, windows, tanks)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '3926', kind: 'HSN', chapter: '39', description: 'Other articles of plastics', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4011', kind: 'HSN', chapter: '40', description: 'New pneumatic tyres, of rubber', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '4013', kind: 'HSN', chapter: '40', description: 'Inner tubes, of rubber', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '4015', kind: 'HSN', chapter: '40', description: 'Surgical and industrial rubber gloves', defaultGstRateBps: 1200, unit: 'PRS' },
  { code: '4016', kind: 'HSN', chapter: '40', description: 'Other articles of vulcanised rubber (gaskets, seals)', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 42-49: Leather, Wood, Paper, Printed Books
  { code: '4202', kind: 'HSN', chapter: '42', description: 'Trunks, suitcases, briefcases, school bags, handbags', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4203', kind: 'HSN', chapter: '42', description: 'Articles of apparel and clothing accessories of leather', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4412', kind: 'HSN', chapter: '44', description: 'Plywood, veneered panels and similar laminated wood', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '4418', kind: 'HSN', chapter: '44', description: 'Builders joinery and carpentry of wood (doors, frames)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4802', kind: 'HSN', chapter: '48', description: 'Uncoated paper and paperboard for writing/printing', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '4818', kind: 'HSN', chapter: '48', description: 'Toilet paper, tissues, towels, napkins of paper', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4819', kind: 'HSN', chapter: '48', description: 'Cartons, boxes, cases, bags of corrugated paper', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4820', kind: 'HSN', chapter: '48', description: 'Registers, account books, note books, diaries', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '4821', kind: 'HSN', chapter: '48', description: 'Paper or paperboard labels of all kinds', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4901', kind: 'HSN', chapter: '49', description: 'Printed books, brochures, leaflets', defaultGstRateBps: 0, unit: 'NOS' },
  { code: '4902', kind: 'HSN', chapter: '49', description: 'Newspapers, journals and periodicals', defaultGstRateBps: 0, unit: 'NOS' },
  { code: '4911', kind: 'HSN', chapter: '49', description: 'Other printed matter (catalogues, posters, trade ads)', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 50-65: Textiles, Apparel, Footwear
  { code: '5208', kind: 'HSN', chapter: '52', description: 'Woven fabrics of cotton', defaultGstRateBps: 500, unit: 'MTR' },
  { code: '5407', kind: 'HSN', chapter: '54', description: 'Woven fabrics of synthetic filament yarn', defaultGstRateBps: 500, unit: 'MTR' },
  { code: '6109', kind: 'HSN', chapter: '61', description: 'T-shirts, singlets and other vests, knitted or crocheted', defaultGstRateBps: 500, unit: 'NOS' },
  { code: '6110', kind: 'HSN', chapter: '61', description: 'Jerseys, pullovers, cardigans, knitted or crocheted', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6203', kind: 'HSN', chapter: '62', description: 'Mens or boys suits, jackets, trousers, shorts', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6204', kind: 'HSN', chapter: '62', description: 'Womens or girls suits, dresses, skirts, trousers', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6205', kind: 'HSN', chapter: '62', description: 'Mens or boys shirts, woven', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6206', kind: 'HSN', chapter: '62', description: 'Womens or girls blouses, shirts and shirt-blouses', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6302', kind: 'HSN', chapter: '63', description: 'Bed linen, table linen, toilet linen and kitchen linen', defaultGstRateBps: 500, unit: 'NOS' },
  { code: '6402', kind: 'HSN', chapter: '64', description: 'Footwear with outer soles and uppers of rubber or plastics', defaultGstRateBps: 1200, unit: 'PRS' },
  { code: '6403', kind: 'HSN', chapter: '64', description: 'Footwear with uppers of leather', defaultGstRateBps: 1800, unit: 'PRS' },
  // Chapter 68-73: Stone, Ceramic, Glass, Iron & Steel
  { code: '6802', kind: 'HSN', chapter: '68', description: 'Worked monumental or building stone (marble/granite slabs)', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '6810', kind: 'HSN', chapter: '68', description: 'Articles of cement, concrete or artificial stone (blocks, pavers)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '6907', kind: 'HSN', chapter: '69', description: 'Ceramic flags and paving, hearth or wall tiles', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '6910', kind: 'HSN', chapter: '69', description: 'Ceramic sinks, wash basins, sanitary fixtures', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7005', kind: 'HSN', chapter: '70', description: 'Float glass and surface ground or polished glass', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '7007', kind: 'HSN', chapter: '70', description: 'Safety glass, toughened or laminated glass', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '7213', kind: 'HSN', chapter: '72', description: 'Bars and rods, hot-rolled, of iron or non-alloy steel', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7214', kind: 'HSN', chapter: '72', description: 'Other bars and rods of iron or steel (TMT bars)', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7306', kind: 'HSN', chapter: '73', description: 'Tubes, pipes and hollow profiles of iron or steel', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7308', kind: 'HSN', chapter: '73', description: 'Structures and parts of structures of iron or steel', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7318', kind: 'HSN', chapter: '73', description: 'Screws, bolts, nuts, washers, rivets of iron or steel', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7323', kind: 'HSN', chapter: '73', description: 'Table, kitchen or household articles of iron or steel', defaultGstRateBps: 1200, unit: 'NOS' },
  // Chapter 76-83: Aluminium, Tools, Hardware
  { code: '7604', kind: 'HSN', chapter: '76', description: 'Aluminium bars, rods and profiles', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7610', kind: 'HSN', chapter: '76', description: 'Aluminium structures, doors, windows and frames', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8203', kind: 'HSN', chapter: '82', description: 'Files, rasps, pliers, pincers, tweezers, metal cutting shears', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8205', kind: 'HSN', chapter: '82', description: 'Hand tools (hammers, screwdrivers, blow lamps)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8301', kind: 'HSN', chapter: '83', description: 'Padlocks and locks of base metal', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8302', kind: 'HSN', chapter: '83', description: 'Base metal mountings, fittings, hinges, castors', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 84-85: Machinery, Computers, Electronics
  { code: '8413', kind: 'HSN', chapter: '84', description: 'Pumps for liquids, fitted with measuring device or not', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8414', kind: 'HSN', chapter: '84', description: 'Air or vacuum pumps, air/gas compressors, fans', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8415', kind: 'HSN', chapter: '84', description: 'Air conditioning machines', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8418', kind: 'HSN', chapter: '84', description: 'Refrigerators, freezers and heat pumps', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8421', kind: 'HSN', chapter: '84', description: 'Filtering or purifying machinery (water purifiers, RO)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8443', kind: 'HSN', chapter: '84', description: 'Printers, copiers, facsimile machines and cartridges', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8450', kind: 'HSN', chapter: '84', description: 'Household or laundry-type washing machines', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8471', kind: 'HSN', chapter: '84', description: 'Automatic data processing machines (laptops, desktops, servers)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8473', kind: 'HSN', chapter: '84', description: 'Parts and accessories for computers and office machines', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8501', kind: 'HSN', chapter: '85', description: 'Electric motors and generators', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8504', kind: 'HSN', chapter: '85', description: 'Electrical transformers, static converters, UPS, inverters', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8507', kind: 'HSN', chapter: '85', description: 'Electric accumulators (lithium-ion, lead-acid batteries)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8516', kind: 'HSN', chapter: '85', description: 'Electric water heaters, irons, ovens, microwaves', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8517', kind: 'HSN', chapter: '85', description: 'Smartphones, telephones, routers, modems, networking gear', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8523', kind: 'HSN', chapter: '85', description: 'Discs, tapes, solid-state storage (SSD, USB, software media)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8525', kind: 'HSN', chapter: '85', description: 'CCTV cameras, digital cameras, video recorders', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8528', kind: 'HSN', chapter: '85', description: 'Monitors, projectors and television receivers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8536', kind: 'HSN', chapter: '85', description: 'Switches, relays, plugs, sockets, MCBs (< 1000V)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8539', kind: 'HSN', chapter: '85', description: 'Electric filament or LED lamps and bulbs', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '8544', kind: 'HSN', chapter: '85', description: 'Insulated wire, cables and optical fibre cables', defaultGstRateBps: 1800, unit: 'MTR' },
  // Chapter 87, 90, 94, 95: Vehicles, Medical Instruments, Furniture, Toys
  { code: '8703', kind: 'HSN', chapter: '87', description: 'Motor cars and other passenger vehicles', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8704', kind: 'HSN', chapter: '87', description: 'Motor vehicles for transport of goods (trucks, vans)', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8708', kind: 'HSN', chapter: '87', description: 'Parts and accessories of motor vehicles', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8711', kind: 'HSN', chapter: '87', description: 'Motorcycles and scooters', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8712', kind: 'HSN', chapter: '87', description: 'Bicycles and other cycles, not motorised', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9018', kind: 'HSN', chapter: '90', description: 'Medical, surgical, dental or veterinary instruments', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9021', kind: 'HSN', chapter: '90', description: 'Orthopaedic appliances, hearing aids, pacemakers', defaultGstRateBps: 500, unit: 'NOS' },
  { code: '9022', kind: 'HSN', chapter: '90', description: 'X-ray and radiology apparatus', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9401', kind: 'HSN', chapter: '94', description: 'Seats and office chairs', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9403', kind: 'HSN', chapter: '94', description: 'Other furniture (desks, tables, wardrobes, beds)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9404', kind: 'HSN', chapter: '94', description: 'Mattresses, pillows, quilts and bedding articles', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9405', kind: 'HSN', chapter: '94', description: 'Luminaires and lighting fittings', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9503', kind: 'HSN', chapter: '95', description: 'Toys, puzzles, scale models', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9608', kind: 'HSN', chapter: '96', description: 'Ball point pens, markers, fountain pens', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9619', kind: 'HSN', chapter: '96', description: 'Sanitary towels, napkins and baby diapers', defaultGstRateBps: 1200, unit: 'NOS' },
  // SAC 99: Services
  { code: '9954', kind: 'SAC', chapter: '99', description: 'Construction services of buildings and civil engineering works', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9961', kind: 'SAC', chapter: '99', description: 'Services in wholesale trade', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9962', kind: 'SAC', chapter: '99', description: 'Services in retail trade', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996311', kind: 'SAC', chapter: '99', description: 'Hotel and room accommodation services', defaultGstRateBps: 1200, unit: 'OTH' },
  { code: '996331', kind: 'SAC', chapter: '99', description: 'Restaurant and food serving services (non-AC/AC)', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '996332', kind: 'SAC', chapter: '99', description: 'Outdoor catering services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996411', kind: 'SAC', chapter: '99', description: 'Local passenger transport services', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '996511', kind: 'SAC', chapter: '99', description: 'Road transport services of goods (GTA)', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '9967', kind: 'SAC', chapter: '99', description: 'Supporting services in transport, warehousing and cold storage', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9968', kind: 'SAC', chapter: '99', description: 'Postal and courier services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9971', kind: 'SAC', chapter: '99', description: 'Financial and related services (banking, broking, advisory)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997212', kind: 'SAC', chapter: '99', description: 'Rental or leasing services involving commercial property', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9973', kind: 'SAC', chapter: '99', description: 'Leasing or rental services without operator (equipment, IP)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9981', kind: 'SAC', chapter: '99', description: 'Research and development services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998211', kind: 'SAC', chapter: '99', description: 'Legal advisory and representation services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998221', kind: 'SAC', chapter: '99', description: 'Financial auditing and chartered accountancy services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998222', kind: 'SAC', chapter: '99', description: 'Accounting, bookkeeping and tax consultancy services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998311', kind: 'SAC', chapter: '99', description: 'Management consulting and business advisory services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998313', kind: 'SAC', chapter: '99', description: 'Information technology (IT) consulting and support services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998314', kind: 'SAC', chapter: '99', description: 'Information technology (IT) design and software development', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998315', kind: 'SAC', chapter: '99', description: 'Hosting and IT infrastructure provisioning services (cloud/SaaS)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998316', kind: 'SAC', chapter: '99', description: 'IT infrastructure and network management services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998321', kind: 'SAC', chapter: '99', description: 'Architectural advisory and engineering design services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998361', kind: 'SAC', chapter: '99', description: 'Advertising services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998365', kind: 'SAC', chapter: '99', description: 'Digital marketing, SEO and online ad placement services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998391', kind: 'SAC', chapter: '99', description: 'Specialty design services (UI/UX, graphic, interior)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9984', kind: 'SAC', chapter: '99', description: 'Telecommunications, broadcasting and information supply', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9985', kind: 'SAC', chapter: '99', description: 'Support services (security, housekeeping, staffing, events)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9987', kind: 'SAC', chapter: '99', description: 'Maintenance, repair and installation services (AMC)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9988', kind: 'SAC', chapter: '99', description: 'Manufacturing services on physical inputs (job work)', defaultGstRateBps: 1200, unit: 'OTH' },
  { code: '9992', kind: 'SAC', chapter: '99', description: 'Education services (exempt for approved courses)', defaultGstRateBps: 0, unit: 'OTH' },
  { code: '999293', kind: 'SAC', chapter: '99', description: 'Commercial training and coaching services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9993', kind: 'SAC', chapter: '99', description: 'Human health and social care services (exempt clinical care)', defaultGstRateBps: 0, unit: 'OTH' },
  { code: '9995', kind: 'SAC', chapter: '99', description: 'Services of membership organisations', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9996', kind: 'SAC', chapter: '99', description: 'Recreational, cultural and sporting services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '9997', kind: 'SAC', chapter: '99', description: 'Other personal services (salon, laundry, dry cleaning)', defaultGstRateBps: 1800, unit: 'OTH' },
];

export function searchHsnSac(query: string, kind?: 'HSN' | 'SAC', limit = 50): HsnSacEntry[] {
  const q = query.trim().toLowerCase();
  const max = Math.max(1, Math.min(200, limit));
  const out: HsnSacEntry[] = [];
  for (const item of HSN_SAC_CATALOG) {
    if (kind && item.kind !== kind) continue;
    if (
      !q ||
      item.code.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.chapter === q
    ) {
      out.push(item);
      if (out.length >= max) break;
    }
  }
  return out;
}

export function lookupHsnSac(code: string): HsnSacEntry | undefined {
  const clean = code.trim();
  return HSN_SAC_CATALOG.find((e) => e.code === clean);
}

export function groupByChapter(kind?: 'HSN' | 'SAC'): Record<string, HsnSacEntry[]> {
  const grouped: Record<string, HsnSacEntry[]> = {};
  for (const item of HSN_SAC_CATALOG) {
    if (kind && item.kind !== kind) continue;
    if (!grouped[item.chapter]) grouped[item.chapter] = [];
    grouped[item.chapter].push(item);
  }
  return grouped;
}

