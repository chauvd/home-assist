import nx from "@nx/eslint-plugin";

const eslintConfig = [
    ...nx.configs["flat/base"],
    ...nx.configs["flat/typescript"],
    ...nx.configs["flat/javascript"],
    {
      "ignores": [
        "**/dist",
        "**/out-tsc",
        "**/vitest.config.*.timestamp*",
        "**/vite.config.*.timestamp*"
      ]
    },
    {
        files: [
            "**/*.{ts,tsx,cts,mts,js,jsx,cjs,mjs}"
        ],
        rules: {
            "@nx/enforce-module-boundaries": [
                "error",
                {
                    enforceBuildableLibDependency: true,
                    allow: [
                        "^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$"
                    ],
                    depConstraints: [
                        {
                            sourceTag: "platform:browser",
                            onlyDependOnLibsWithTags: ["platform:browser", "platform:shared"]
                        },
                        {
                            sourceTag: "platform:server",
                            onlyDependOnLibsWithTags: ["platform:server", "platform:shared"]
                        },
                        {
                            sourceTag: "platform:shared",
                            onlyDependOnLibsWithTags: ["platform:shared"]
                        },
                        {
                            sourceTag: "type:domain",
                            notDependOnLibsWithTags: ["type:integration"]
                        },
                        {
                            sourceTag: "*",
                            notDependOnLibsWithTags: ["type:app", "type:e2e"]
                        }
                    ]
                }
            ]
        }
    },
    {
        files: [
            "**/*.ts",
            "**/*.tsx",
            "**/*.cts",
            "**/*.mts",
            "**/*.js",
            "**/*.jsx",
            "**/*.cjs",
            "**/*.mjs"
        ],
        // Override or add rules here
        rules: {}
    }
];

export default eslintConfig;
