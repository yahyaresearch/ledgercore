import { HSN_SAC_CATALOG, type HsnSacEntry } from './hsn_sac_catalog.ts';

// Extended commercial HSN/SAC entries covering industrial chemicals, textiles,
// metals, electricals, machinery, medical devices, logistics, IT, and education.
export const HSN_SAC_EXTENDED: HsnSacEntry[] = [
  // Chapter 28-29: Inorganic & Organic Chemicals
  { code: '2801', kind: 'HSN', chapter: '28', description: 'Fluorine, chlorine, bromine and iodine', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2804', kind: 'HSN', chapter: '28', description: 'Hydrogen, rare gases and other non-metals (oxygen, nitrogen)', defaultGstRateBps: 1800, unit: 'CUM' },
  { code: '2806', kind: 'HSN', chapter: '28', description: 'Hydrogen chloride (hydrochloric acid); chlorosulphuric acid', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2807', kind: 'HSN', chapter: '28', description: 'Sulphuric acid; oleum', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2811', kind: 'HSN', chapter: '28', description: 'Other inorganic acids and oxygen compounds of non-metals', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2814', kind: 'HSN', chapter: '28', description: 'Ammonia, anhydrous or in aqueous solution', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2815', kind: 'HSN', chapter: '28', description: 'Sodium hydroxide (caustic soda); potassium hydroxide', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2827', kind: 'HSN', chapter: '28', description: 'Chlorides, chloride oxides and bromides', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2828', kind: 'HSN', chapter: '28', description: 'Hypochlorites (bleaching powder, sodium hypochlorite)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2833', kind: 'HSN', chapter: '28', description: 'Sulphates; alums; peroxosulphates', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2835', kind: 'HSN', chapter: '28', description: 'Phosphinates, phosphonates and phosphates', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2836', kind: 'HSN', chapter: '28', description: 'Carbonates (soda ash, baking soda, calcium carbonate)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2847', kind: 'HSN', chapter: '28', description: 'Hydrogen peroxide', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2902', kind: 'HSN', chapter: '29', description: 'Cyclic hydrocarbons (benzene, toluene, xylene)', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2905', kind: 'HSN', chapter: '29', description: 'Acyclic alcohols (methanol, isopropanol, glycerin)', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2914', kind: 'HSN', chapter: '29', description: 'Ketones and quinones (acetone, MEK)', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2915', kind: 'HSN', chapter: '29', description: 'Saturated acyclic monocarboxylic acids (acetic acid)', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '2918', kind: 'HSN', chapter: '29', description: 'Carboxylic acids with oxygen function (citric acid)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2922', kind: 'HSN', chapter: '29', description: 'Oxygen-function amino-compounds', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2936', kind: 'HSN', chapter: '29', description: 'Provitamins and vitamins, natural or synthesized', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '2941', kind: 'HSN', chapter: '29', description: 'Antibiotics (bulk API)', defaultGstRateBps: 1800, unit: 'KGS' },
  // Chapter 32-38: Dyes, Coatings, Industrial Auxiliaries
  { code: '3204', kind: 'HSN', chapter: '32', description: 'Synthetic organic colouring matter and dyes', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3206', kind: 'HSN', chapter: '32', description: 'Other colouring matter and masterbatches', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3210', kind: 'HSN', chapter: '32', description: 'Other paints, varnishes and prepared water pigments', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3212', kind: 'HSN', chapter: '32', description: 'Pigments dispersed in non-aqueous media, stamping foils', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3213', kind: 'HSN', chapter: '32', description: 'Artists, students or signboard painters colours', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '3403', kind: 'HSN', chapter: '34', description: 'Lubricating preparations and anti-rust oils', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3404', kind: 'HSN', chapter: '34', description: 'Artificial waxes and prepared waxes', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3605', kind: 'HSN', chapter: '36', description: 'Matches (other than pyrotechnic articles)', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '3801', kind: 'HSN', chapter: '38', description: 'Artificial graphite and preparations', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3802', kind: 'HSN', chapter: '38', description: 'Activated carbon and activated mineral products', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3814', kind: 'HSN', chapter: '38', description: 'Organic composite solvents and thinners', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3816', kind: 'HSN', chapter: '38', description: 'Refractory cements, mortars and concretes', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3819', kind: 'HSN', chapter: '38', description: 'Hydraulic brake fluids and transmission liquids', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3820', kind: 'HSN', chapter: '38', description: 'Anti-freezing preparations and coolants', defaultGstRateBps: 1800, unit: 'LTR' },
  { code: '3824', kind: 'HSN', chapter: '38', description: 'Prepared binders for foundry moulds; construction admixtures', defaultGstRateBps: 1800, unit: 'KGS' },
  // Chapter 39: Polymers & Packaging
  { code: '3901', kind: 'HSN', chapter: '39', description: 'Polymers of ethylene in primary forms (LDPE, HDPE granules)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3902', kind: 'HSN', chapter: '39', description: 'Polymers of propylene in primary forms (PP granules)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3903', kind: 'HSN', chapter: '39', description: 'Polymers of styrene in primary forms (PS, ABS)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3904', kind: 'HSN', chapter: '39', description: 'Polymers of vinyl chloride (PVC resin)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3907', kind: 'HSN', chapter: '39', description: 'Polyacetals, polyesters, epoxy resins, PET chips', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3909', kind: 'HSN', chapter: '39', description: 'Amino-resins, phenolic resins and polyurethanes', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3910', kind: 'HSN', chapter: '39', description: 'Silicones in primary forms', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '3916', kind: 'HSN', chapter: '39', description: 'Monofilament, rods, sticks and profile shapes of plastics', defaultGstRateBps: 1800, unit: 'MTR' },
  { code: '3918', kind: 'HSN', chapter: '39', description: 'Floor coverings of plastics (vinyl/PVC flooring)', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '3921', kind: 'HSN', chapter: '39', description: 'Cellular plastic plates, sheets, foam and laminates', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '3922', kind: 'HSN', chapter: '39', description: 'Baths, shower-baths, sinks and sanitary-ware of plastics', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 40: Rubber Industrial Goods
  { code: '4001', kind: 'HSN', chapter: '40', description: 'Natural rubber, latex, smoked sheets', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '4002', kind: 'HSN', chapter: '40', description: 'Synthetic rubber and factice', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '4008', kind: 'HSN', chapter: '40', description: 'Plates, sheets, strip and profile shapes of vulcanised rubber', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '4009', kind: 'HSN', chapter: '40', description: 'Tubes, pipes and hoses of vulcanised rubber', defaultGstRateBps: 1800, unit: 'MTR' },
  { code: '4010', kind: 'HSN', chapter: '40', description: 'Conveyor or transmission belts of vulcanised rubber (V-belts)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4014', kind: 'HSN', chapter: '40', description: 'Hygienic or pharmaceutical articles of rubber', defaultGstRateBps: 1200, unit: 'NOS' },
  // Chapter 44-48: Timber, Board, Paper & Packaging
  { code: '4407', kind: 'HSN', chapter: '44', description: 'Wood sawn or chipped lengthwise (timber planks)', defaultGstRateBps: 1800, unit: 'CUM' },
  { code: '4408', kind: 'HSN', chapter: '44', description: 'Sheets for veneering (plywood veneers)', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '4410', kind: 'HSN', chapter: '44', description: 'Particle board, oriented strand board (OSB)', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '4411', kind: 'HSN', chapter: '44', description: 'Fibreboard of wood (MDF, HDF)', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '4415', kind: 'HSN', chapter: '44', description: 'Packing cases, boxes, crates, drums and pallets of wood', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '4804', kind: 'HSN', chapter: '48', description: 'Uncoated kraft paper and paperboard', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '4808', kind: 'HSN', chapter: '48', description: 'Corrugated paper and paperboard rolls/sheets', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '4810', kind: 'HSN', chapter: '48', description: 'Coated paper and paperboard (art paper, duplex board)', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '4811', kind: 'HSN', chapter: '48', description: 'Paper coated with plastic, wax, or adhesive (thermal paper)', defaultGstRateBps: 1800, unit: 'ROL' },
  { code: '4817', kind: 'HSN', chapter: '48', description: 'Envelopes, letter cards, plain postcards', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '4823', kind: 'HSN', chapter: '48', description: 'Other paper articles (filter paper, trays, paper cups)', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 52-63: Textiles, Yarn, Home Furnishings
  { code: '5205', kind: 'HSN', chapter: '52', description: 'Cotton yarn (single or multiple)', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '5209', kind: 'HSN', chapter: '52', description: 'Woven fabrics of cotton (> 200 g/m2, denim)', defaultGstRateBps: 500, unit: 'MTR' },
  { code: '5402', kind: 'HSN', chapter: '54', description: 'Synthetic filament yarn (polyester, nylon)', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '5509', kind: 'HSN', chapter: '55', description: 'Yarn of synthetic staple fibres', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '5515', kind: 'HSN', chapter: '55', description: 'Other woven fabrics of synthetic staple fibres', defaultGstRateBps: 500, unit: 'MTR' },
  { code: '5603', kind: 'HSN', chapter: '56', description: 'Nonwovens (PP spunbond, filter media, medical drapes)', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '5607', kind: 'HSN', chapter: '56', description: 'Twine, cordage, ropes and cables', defaultGstRateBps: 1200, unit: 'KGS' },
  { code: '5702', kind: 'HSN', chapter: '57', description: 'Carpets and other textile floor coverings, woven', defaultGstRateBps: 1200, unit: 'SQM' },
  { code: '5806', kind: 'HSN', chapter: '58', description: 'Narrow woven fabrics, ribbons, elastic tapes', defaultGstRateBps: 500, unit: 'MTR' },
  { code: '5903', kind: 'HSN', chapter: '59', description: 'Textile fabrics impregnated/coated with plastics (tarpaulin)', defaultGstRateBps: 1200, unit: 'SQM' },
  { code: '6006', kind: 'HSN', chapter: '60', description: 'Other knitted or crocheted fabrics', defaultGstRateBps: 500, unit: 'KGS' },
  { code: '6105', kind: 'HSN', chapter: '61', description: 'Mens or boys shirts, knitted or crocheted', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6106', kind: 'HSN', chapter: '61', description: 'Womens or girls blouses and shirts, knitted', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6209', kind: 'HSN', chapter: '62', description: 'Babies garments and clothing accessories', defaultGstRateBps: 500, unit: 'NOS' },
  { code: '6211', kind: 'HSN', chapter: '62', description: 'Track suits, ski suits, industrial uniforms', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6301', kind: 'HSN', chapter: '63', description: 'Blankets and travelling rugs', defaultGstRateBps: 500, unit: 'NOS' },
  { code: '6303', kind: 'HSN', chapter: '63', description: 'Curtains, drapes and interior blinds', defaultGstRateBps: 500, unit: 'NOS' },
  { code: '6305', kind: 'HSN', chapter: '63', description: 'Sacks and bags used for packing goods (PP woven/jute)', defaultGstRateBps: 500, unit: 'NOS' },
  // Chapter 68-74: Building Materials, Steel, Copper
  { code: '6804', kind: 'HSN', chapter: '68', description: 'Millstones, grindstones and abrasive cutting wheels', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '6805', kind: 'HSN', chapter: '68', description: 'Natural or artificial abrasive powder/sandpaper', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '6806', kind: 'HSN', chapter: '68', description: 'Slag wool, rock wool and mineral insulation', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '6809', kind: 'HSN', chapter: '68', description: 'Articles of plaster/gypsum board (drywall)', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '6811', kind: 'HSN', chapter: '68', description: 'Articles of fibre-cement (roofing sheets, boards)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '6901', kind: 'HSN', chapter: '69', description: 'Bricks, blocks and ceramic goods of siliceous earths', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '6904', kind: 'HSN', chapter: '69', description: 'Ceramic building bricks, flooring blocks', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '7009', kind: 'HSN', chapter: '70', description: 'Glass mirrors, framed or unframed', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7010', kind: 'HSN', chapter: '70', description: 'Glass bottles, jars and containers for packing', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7019', kind: 'HSN', chapter: '70', description: 'Glass fibres and fibreglass mats/insulation', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7208', kind: 'HSN', chapter: '72', description: 'Flat-rolled products of iron/steel, hot-rolled (HR coils/sheets)', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7209', kind: 'HSN', chapter: '72', description: 'Flat-rolled products of iron/steel, cold-rolled (CR sheets)', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7210', kind: 'HSN', chapter: '72', description: 'Galvanised or colour-coated steel sheets (GI/PPGI)', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7216', kind: 'HSN', chapter: '72', description: 'Angles, shapes and sections of iron/steel (beams, channels)', defaultGstRateBps: 1800, unit: 'MTS' },
  { code: '7219', kind: 'HSN', chapter: '72', description: 'Flat-rolled products of stainless steel (SS coils/sheets)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7304', kind: 'HSN', chapter: '73', description: 'Seamless tubes, pipes and hollow profiles of iron/steel', defaultGstRateBps: 1800, unit: 'MTR' },
  { code: '7307', kind: 'HSN', chapter: '73', description: 'Tube or pipe fittings (flanges, elbows, couplings)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7309', kind: 'HSN', chapter: '73', description: 'Metal reservoirs, tanks, vats (> 300 litres)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7310', kind: 'HSN', chapter: '73', description: 'Metal drums, cans, boxes (< 300 litres)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7312', kind: 'HSN', chapter: '73', description: 'Stranded wire, ropes, cables of iron/steel', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7314', kind: 'HSN', chapter: '73', description: 'Wire cloth, grill, netting and fencing of iron/steel', defaultGstRateBps: 1800, unit: 'SQM' },
  { code: '7315', kind: 'HSN', chapter: '73', description: 'Chain and parts thereof of iron or steel', defaultGstRateBps: 1800, unit: 'MTR' },
  { code: '7320', kind: 'HSN', chapter: '73', description: 'Springs and leaves for springs of iron or steel', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7324', kind: 'HSN', chapter: '73', description: 'Sanitary ware and parts thereof of iron/steel (SS sinks)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7326', kind: 'HSN', chapter: '73', description: 'Other articles of iron or steel (forgings, brackets)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7407', kind: 'HSN', chapter: '74', description: 'Copper bars, rods and profiles', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7408', kind: 'HSN', chapter: '74', description: 'Copper wire (winding wire, bare conductor)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7411', kind: 'HSN', chapter: '74', description: 'Copper tubes and pipes (HVAC/refrigeration)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7412', kind: 'HSN', chapter: '74', description: 'Copper tube or pipe fittings', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '7419', kind: 'HSN', chapter: '74', description: 'Other articles of copper/brass', defaultGstRateBps: 1800, unit: 'KGS' },
  // Chapter 76-83: Aluminium, Hand Tools, Hardware
  { code: '7606', kind: 'HSN', chapter: '76', description: 'Aluminium plates, sheets and strip', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7607', kind: 'HSN', chapter: '76', description: 'Aluminium foil (packaging/insulation)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7608', kind: 'HSN', chapter: '76', description: 'Aluminium tubes and pipes', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7614', kind: 'HSN', chapter: '76', description: 'Stranded wire, cables of aluminium (ACSR conductors)', defaultGstRateBps: 1800, unit: 'KGS' },
  { code: '7616', kind: 'HSN', chapter: '76', description: 'Other articles of aluminium (ladders, castings)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8202', kind: 'HSN', chapter: '82', description: 'Hand saws and blades for saws', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8204', kind: 'HSN', chapter: '82', description: 'Hand-operated spanners, wrenches and sockets', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8207', kind: 'HSN', chapter: '82', description: 'Interchangeable tools (drill bits, taps, dies, milling cutters)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8208', kind: 'HSN', chapter: '82', description: 'Knives and cutting blades for machines', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8303', kind: 'HSN', chapter: '83', description: 'Armoured or reinforced safes, strong-boxes and lockers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8307', kind: 'HSN', chapter: '83', description: 'Flexible tubing of base metal', defaultGstRateBps: 1800, unit: 'MTR' },
  { code: '8309', kind: 'HSN', chapter: '83', description: 'Stoppers, caps, lids and crown corks of base metal', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8311', kind: 'HSN', chapter: '83', description: 'Welding rods, electrodes and brazing wires', defaultGstRateBps: 1800, unit: 'KGS' },
  // Chapter 84: Industrial Machinery & Parts
  { code: '8407', kind: 'HSN', chapter: '84', description: 'Spark-ignition reciprocating internal combustion engines', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8408', kind: 'HSN', chapter: '84', description: 'Compression-ignition (diesel) engines', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8409', kind: 'HSN', chapter: '84', description: 'Parts suitable for internal combustion engines', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8412', kind: 'HSN', chapter: '84', description: 'Hydraulic and pneumatic engines and motors', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8416', kind: 'HSN', chapter: '84', description: 'Furnace burners for liquid fuel, gas or pulverised solid fuel', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8419', kind: 'HSN', chapter: '84', description: 'Heat exchange units, chillers, dryers, sterilizers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8422', kind: 'HSN', chapter: '84', description: 'Dishwashing, bottling, filling and packing machines', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8423', kind: 'HSN', chapter: '84', description: 'Weighing machinery (scales, weighbridges)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8424', kind: 'HSN', chapter: '84', description: 'Fire extinguishers, spray guns, pressure washers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8425', kind: 'HSN', chapter: '84', description: 'Pulley tackle, hoists, winches and jacks', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8426', kind: 'HSN', chapter: '84', description: 'Derricks, cranes and mobile lifting frames', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8427', kind: 'HSN', chapter: '84', description: 'Fork-lift trucks and material handling trucks', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8428', kind: 'HSN', chapter: '84', description: 'Elevators, escalators and conveyor systems', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8429', kind: 'HSN', chapter: '84', description: 'Self-propelled bulldozers, excavators and road rollers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8431', kind: 'HSN', chapter: '84', description: 'Parts for hoists, cranes, forklifts and excavators', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8432', kind: 'HSN', chapter: '84', description: 'Agricultural machinery for soil preparation', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '8436', kind: 'HSN', chapter: '84', description: 'Agricultural, horticultural, poultry-keeping machinery', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '8441', kind: 'HSN', chapter: '84', description: 'Cutting and carton-making machines for paper/board', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8452', kind: 'HSN', chapter: '84', description: 'Sewing machines (domestic and industrial)', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '8458', kind: 'HSN', chapter: '84', description: 'Lathes (including CNC turning centres) for metal', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8459', kind: 'HSN', chapter: '84', description: 'Machine-tools for drilling, boring, milling, threading', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8462', kind: 'HSN', chapter: '84', description: 'Bending, folding, straightening, punching, shearing presses', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8466', kind: 'HSN', chapter: '84', description: 'Parts and accessories for CNC/machine tools', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8467', kind: 'HSN', chapter: '84', description: 'Pneumatic or electric hand tools (angle grinders, drills)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8474', kind: 'HSN', chapter: '84', description: 'Concrete mixers, crushing and screening machinery', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8477', kind: 'HSN', chapter: '84', description: 'Injection moulding and plastic/rubber processing machines', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8481', kind: 'HSN', chapter: '84', description: 'Taps, cocks, industrial valves (ball, gate, butterfly)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8482', kind: 'HSN', chapter: '84', description: 'Ball or roller bearings', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8483', kind: 'HSN', chapter: '84', description: 'Transmission shafts, gears, gearboxes, pulleys, couplings', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8484', kind: 'HSN', chapter: '84', description: 'Gaskets and mechanical seals', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 85: Electrical, Solar, Electronics, Telecom
  { code: '8502', kind: 'HSN', chapter: '85', description: 'Electric generating sets (DG sets) and rotary converters', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8503', kind: 'HSN', chapter: '85', description: 'Parts suitable for electric motors and generators', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8506', kind: 'HSN', chapter: '85', description: 'Primary cells and primary batteries', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8508', kind: 'HSN', chapter: '85', description: 'Vacuum cleaners (domestic and industrial)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8509', kind: 'HSN', chapter: '85', description: 'Domestic mixers, grinders, blenders', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8511', kind: 'HSN', chapter: '85', description: 'Starter motors, alternators, ignition coils for vehicles', defaultGstRateBps: 2800, unit: 'NOS' },
  { code: '8514', kind: 'HSN', chapter: '85', description: 'Industrial electric furnaces and induction ovens', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8515', kind: 'HSN', chapter: '85', description: 'Electric soldering, brazing and welding machines', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8518', kind: 'HSN', chapter: '85', description: 'Microphones, loudspeakers, headphones, amplifiers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8529', kind: 'HSN', chapter: '85', description: 'Parts suitable for TVs, monitors, cameras, telecom', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8531', kind: 'HSN', chapter: '85', description: 'Fire alarm panels, sirens, indicator panels', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8532', kind: 'HSN', chapter: '85', description: 'Electrical capacitors (power factor APFC banks)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8535', kind: 'HSN', chapter: '85', description: 'High voltage switchgear (> 1000V, VCB, isolators)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8537', kind: 'HSN', chapter: '85', description: 'Control panels, PCC, MCC, distribution boards, PLC cabinets', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8538', kind: 'HSN', chapter: '85', description: 'Parts for electrical switchgear and control panels', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8541', kind: 'HSN', chapter: '85', description: 'Solar photovoltaic cells, modules and LEDs', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '8542', kind: 'HSN', chapter: '85', description: 'Electronic integrated circuits (ICs, microcontrollers)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8543', kind: 'HSN', chapter: '85', description: 'Signal generators, VFDs, RFID/biometric devices', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '8546', kind: 'HSN', chapter: '85', description: 'Electrical insulators of any material', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 90: Optical, Measuring, Medical & Testing
  { code: '9001', kind: 'HSN', chapter: '90', description: 'Optical fibres, contact lenses, spectacle lenses', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9004', kind: 'HSN', chapter: '90', description: 'Spectacles, goggles (safety/protective)', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9015', kind: 'HSN', chapter: '90', description: 'Surveying instruments (total stations, GPS levels)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9017', kind: 'HSN', chapter: '90', description: 'Vernier calipers, micrometers, drawing/measuring tools', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9019', kind: 'HSN', chapter: '90', description: 'Therapy, oxygen and respiratory apparatus', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9025', kind: 'HSN', chapter: '90', description: 'Thermometers, hygrometers, barometers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9026', kind: 'HSN', chapter: '90', description: 'Flow meters, pressure gauges, level sensors', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9027', kind: 'HSN', chapter: '90', description: 'Gas/liquid analysis instruments, spectrophotometers', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9028', kind: 'HSN', chapter: '90', description: 'Gas, liquid or electricity supply meters (energy meters)', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9030', kind: 'HSN', chapter: '90', description: 'Multimeters, oscilloscopes, clamp meters', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9032', kind: 'HSN', chapter: '90', description: 'Thermostats, automatic voltage regulators, process controllers', defaultGstRateBps: 1800, unit: 'NOS' },
  // Chapter 94-96: Interiors, Sports, Office
  { code: '9402', kind: 'HSN', chapter: '94', description: 'Medical, surgical, dental or hospital beds and chairs', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9406', kind: 'HSN', chapter: '94', description: 'Prefabricated buildings, PEB structures, porta cabins', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9506', kind: 'HSN', chapter: '95', description: 'Gym, fitness, cricket, football and sports equipment', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9603', kind: 'HSN', chapter: '96', description: 'Brooms, brushes, paint rollers and mops', defaultGstRateBps: 1800, unit: 'NOS' },
  { code: '9609', kind: 'HSN', chapter: '96', description: 'Pencils, crayons, chalks', defaultGstRateBps: 1200, unit: 'NOS' },
  { code: '9612', kind: 'HSN', chapter: '96', description: 'Barcode/printer ribbons and ink-pads', defaultGstRateBps: 1800, unit: 'NOS' },
  // Extended SAC 99 Services (Detailed 6-digit codes)
  { code: '995411', kind: 'SAC', chapter: '99', description: 'General construction services of single/multi-dwelling residential buildings', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '995413', kind: 'SAC', chapter: '99', description: 'General construction services of industrial buildings', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '995461', kind: 'SAC', chapter: '99', description: 'Electrical installation services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '995462', kind: 'SAC', chapter: '99', description: 'Water plumbing and drain laying services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '995463', kind: 'SAC', chapter: '99', description: 'HVAC, heating, ventilation and air conditioning installation', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '995464', kind: 'SAC', chapter: '99', description: 'Gas fitting and fire safety installation services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '995473', kind: 'SAC', chapter: '99', description: 'Painting and coating services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '995474', kind: 'SAC', chapter: '99', description: 'Floor and wall tiling services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996412', kind: 'SAC', chapter: '99', description: 'Taxi and cab rental services with driver', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '996425', kind: 'SAC', chapter: '99', description: 'Scheduled air transport of passengers (economy)', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '996521', kind: 'SAC', chapter: '99', description: 'Coastal and transoceanic water transport of freight', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '996531', kind: 'SAC', chapter: '99', description: 'Air transport services of freight (cargo)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996711', kind: 'SAC', chapter: '99', description: 'Container handling and port terminal services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996721', kind: 'SAC', chapter: '99', description: 'Cold storage and refrigerated warehousing services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996729', kind: 'SAC', chapter: '99', description: 'General warehousing and storage services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996741', kind: 'SAC', chapter: '99', description: 'Customs house agent (CHA) and clearing services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996791', kind: 'SAC', chapter: '99', description: 'Freight agency, forwarding and brokerage services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '996812', kind: 'SAC', chapter: '99', description: 'Courier and express parcel delivery services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997113', kind: 'SAC', chapter: '99', description: 'Credit-granting and loan processing fee services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997135', kind: 'SAC', chapter: '99', description: 'General insurance services (motor, fire, marine, health)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997152', kind: 'SAC', chapter: '99', description: 'Securities and stock brokerage services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997158', kind: 'SAC', chapter: '99', description: 'Payment gateway and merchant acquiring charges', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997211', kind: 'SAC', chapter: '99', description: 'Rental or leasing services involving residential property (exempt)', defaultGstRateBps: 0, unit: 'OTH' },
  { code: '997221', kind: 'SAC', chapter: '99', description: 'Property management services on fee or contract basis', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997311', kind: 'SAC', chapter: '99', description: 'Leasing of motor vehicles without operator', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997319', kind: 'SAC', chapter: '99', description: 'Leasing of industrial machinery and equipment', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997331', kind: 'SAC', chapter: '99', description: 'Licensing services for right to use computer software', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '997332', kind: 'SAC', chapter: '99', description: 'Licensing of trademarks, brands and franchises', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998212', kind: 'SAC', chapter: '99', description: 'Legal documentation and certification services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998231', kind: 'SAC', chapter: '99', description: 'Corporate tax consulting and filing services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998232', kind: 'SAC', chapter: '99', description: 'GST compliance, return filing and advisory services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998240', kind: 'SAC', chapter: '99', description: 'Insolvency and receivership services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998312', kind: 'SAC', chapter: '99', description: 'Business process management (BPM) and payroll outsourcing', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998319', kind: 'SAC', chapter: '99', description: 'Data analytics, BI and AI model development services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998331', kind: 'SAC', chapter: '99', description: 'Engineering advisory and structural design services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998346', kind: 'SAC', chapter: '99', description: 'Technical testing, calibration and lab analysis services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998362', kind: 'SAC', chapter: '99', description: 'Sale of advertising space in print media', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '998366', kind: 'SAC', chapter: '99', description: 'Sale of internet advertising space (PPC, display ads)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998371', kind: 'SAC', chapter: '99', description: 'Market research and public opinion polling services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998381', kind: 'SAC', chapter: '99', description: 'Portrait and commercial photography services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998392', kind: 'SAC', chapter: '99', description: 'Interior decoration and spatial design services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998395', kind: 'SAC', chapter: '99', description: 'Translation and interpretation services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998413', kind: 'SAC', chapter: '99', description: 'Mobile telecom and cellular connectivity services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998422', kind: 'SAC', chapter: '99', description: 'Fixed-line broadband and leased line internet services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998431', kind: 'SAC', chapter: '99', description: 'Online text based information/data API subscriptions', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998512', kind: 'SAC', chapter: '99', description: 'Executive search and permanent placement services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998513', kind: 'SAC', chapter: '99', description: 'Contract staffing and temporary manpower supply', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998525', kind: 'SAC', chapter: '99', description: 'Security guard and surveillance services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998531', kind: 'SAC', chapter: '99', description: 'Disinfecting, fumigation and pest control services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998533', kind: 'SAC', chapter: '99', description: 'General cleaning, housekeeping and facility management', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998594', kind: 'SAC', chapter: '99', description: 'Packaging and co-packing services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998596', kind: 'SAC', chapter: '99', description: 'Events, exhibitions, conference and trade show organization', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998714', kind: 'SAC', chapter: '99', description: 'Maintenance and repair of motor vehicles', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998716', kind: 'SAC', chapter: '99', description: 'Maintenance and repair of computers and IT peripherals', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998717', kind: 'SAC', chapter: '99', description: 'Maintenance and repair of commercial/industrial machinery', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998719', kind: 'SAC', chapter: '99', description: 'Maintenance and repair of elevators, HVAC and generators', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998729', kind: 'SAC', chapter: '99', description: 'Annual maintenance contract (AMC) services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '998821', kind: 'SAC', chapter: '99', description: 'Textile job work (dyeing, weaving, embroidery, stitching)', defaultGstRateBps: 500, unit: 'OTH' },
  { code: '998873', kind: 'SAC', chapter: '99', description: 'Metal job work (CNC machining, plating, powder coating)', defaultGstRateBps: 1200, unit: 'OTH' },
  { code: '998912', kind: 'SAC', chapter: '99', description: 'Printing and reproduction services (offset, digital)', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '999312', kind: 'SAC', chapter: '99', description: 'Medical and dental clinic outpatient services (exempt)', defaultGstRateBps: 0, unit: 'OTH' },
  { code: '999316', kind: 'SAC', chapter: '99', description: 'Pathology and diagnostic lab testing services (exempt)', defaultGstRateBps: 0, unit: 'OTH' },
  { code: '999712', kind: 'SAC', chapter: '99', description: 'Dry cleaning and commercial laundry services', defaultGstRateBps: 1800, unit: 'OTH' },
  { code: '999722', kind: 'SAC', chapter: '99', description: 'Salon, spa, grooming and wellness services', defaultGstRateBps: 1800, unit: 'OTH' },
];

export const FULL_HSN_SAC_CATALOG: HsnSacEntry[] = (() => {
  const seen = new Set<string>();
  const combined: HsnSacEntry[] = [];
  for (const item of [...HSN_SAC_CATALOG, ...HSN_SAC_EXTENDED]) {
    if (seen.has(item.code)) continue;
    seen.add(item.code);
    combined.push(item);
  }
  return combined.sort((a, b) => a.code.localeCompare(b.code));
})();

export function filterByGstSlab(rateBps: number, kind?: 'HSN' | 'SAC'): HsnSacEntry[] {
  return FULL_HSN_SAC_CATALOG.filter((e) => e.defaultGstRateBps === rateBps && (!kind || e.kind === kind));
}

export function searchFullHsnSac(query: string, opts?: { kind?: 'HSN' | 'SAC'; rateBps?: number; limit?: number }): HsnSacEntry[] {
  const q = query.trim().toLowerCase();
  const limit = Math.max(1, Math.min(250, opts?.limit ?? 60));
  const results: HsnSacEntry[] = [];
  for (const e of FULL_HSN_SAC_CATALOG) {
    if (opts?.kind && e.kind !== opts.kind) continue;
    if (typeof opts?.rateBps === 'number' && e.defaultGstRateBps !== opts.rateBps) continue;
    if (
      !q ||
      e.code.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.chapter === q
    ) {
      results.push(e);
      if (results.length >= limit) break;
    }
  }
  return results;
}

export function summarizeCatalogByRate(): Array<{ rateBps: number; ratePct: string; hsnCount: number; sacCount: number; total: number }> {
  const map = new Map<number, { hsnCount: number; sacCount: number }>();
  for (const e of FULL_HSN_SAC_CATALOG) {
    const slot = map.get(e.defaultGstRateBps) ?? { hsnCount: 0, sacCount: 0 };
    if (e.kind === 'HSN') slot.hsnCount += 1;
    else slot.sacCount += 1;
    map.set(e.defaultGstRateBps, slot);
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rateBps, s]) => ({
      rateBps,
      ratePct: `${(rateBps / 100).toFixed(rateBps % 100 === 0 ? 0 : 2)}%`,
      hsnCount: s.hsnCount,
      sacCount: s.sacCount,
      total: s.hsnCount + s.sacCount,
    }));
}

