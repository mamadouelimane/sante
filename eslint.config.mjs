import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Next.js 16 : configuration ESLint « à plat » (la commande `next lint` n'existe plus, on lance `eslint` directement)
const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  // Règles du compilateur React (eslint-plugin-react-hooks 7), nouvelles avec Next 16 : l'application n'utilise pas le
  // compilateur, et « purity » signale à tort Date.now() dans les composants serveur (rendus une seule fois par requête).
  { rules: { "react-hooks/purity": "off", "react-hooks/set-state-in-effect": "off", "react-hooks/static-components": "off", "react-hooks/immutability": "off" } },
  { ignores: ["node_modules/**", ".next/**", ".open-next/**", ".wrangler/**", "out/**", "build/**", "next-env.d.ts", "mobile/**", "deploy/**"] },
];

export default eslintConfig;
