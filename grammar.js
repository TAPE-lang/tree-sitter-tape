/**
 * @file Parser for the TAPE programming language
 * @author Theophilus Nenhanga <theonenhanga@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

export default grammar({
  name: "tape",

  rules: {
    // TODO: add the actual grammar rules
    source_file: $ => "hello"
  }
});
