package tree_sitter_tape_test

import (
	"testing"

	tree_sitter "github.com/tree-sitter/go-tree-sitter"
	tree_sitter_tape "github.com/TAPE-lang/tree-sitter-tape/bindings/go"
)

func TestCanLoadGrammar(t *testing.T) {
	language := tree_sitter.NewLanguage(tree_sitter_tape.Language())
	if language == nil {
		t.Errorf("Error loading TAPE grammar")
	}
}
