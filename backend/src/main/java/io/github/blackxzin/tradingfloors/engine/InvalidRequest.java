package io.github.blackxzin.tradingfloors.engine;

/** A request refused by this backend; its message is our own text and may be shown to the client. */
public class InvalidRequest extends IllegalArgumentException {

    public InvalidRequest(String message) {
        super(message);
    }
}
