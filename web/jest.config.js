/** @type {import('jest').Config} */
module.exports = {
    testEnvironment: "node",
    transform: {
        "^.+\\.(t|j)sx?$": ["ts-jest", { tsconfig: "tsconfig.json" }]
    },
    moduleFileExtensions: ["ts", "tsx", "js", "jsx", "json"],
    testMatch: ["**/__tests__/**/*.test.(ts|tsx|js)"],
    setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
    roots: ["<rootDir>"]
};
