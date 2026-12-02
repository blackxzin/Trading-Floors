package io.github.blackxzin.tradingfloors.web;

import io.github.blackxzin.tradingfloors.engine.InvalidRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
class Errors {

    private static final Logger LOG = LoggerFactory.getLogger(Errors.class);

    private static ResponseEntity<String> problem(int status, String code, String detail) {
        return ResponseEntity.status(status).header("Content-Type", "application/problem+json")
                .body(Problem.json(status, code, detail));
    }

    @ExceptionHandler(ApiController.NotFound.class)
    ResponseEntity<String> notFound() {
        return problem(404, "NOT_FOUND", "Não encontrado.");
    }

    @ExceptionHandler(InvalidRequest.class)
    ResponseEntity<String> invalid(InvalidRequest e) {
        return problem(400, "INVALID_REQUEST", e.getMessage());
    }

    // library messages are never echoed
    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<String> illegal() {
        return problem(400, "INVALID_REQUEST", "Pedido inválido.");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<String> mismatch() {
        return problem(400, "INVALID_REQUEST", "Parâmetro inválido.");
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<String> other(Exception e) {
        if (e instanceof ErrorResponse known) {
            int status = known.getStatusCode().value();
            return problem(status, "HTTP_" + status, "Pedido não aceito.");
        }
        LOG.error("Unexpected error", e);
        return problem(500, "INTERNAL", "Erro interno.");
    }
}
