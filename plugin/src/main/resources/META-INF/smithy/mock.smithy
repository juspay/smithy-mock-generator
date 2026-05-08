$version: "2.0"

namespace mock

@trait(selector: "operation")
structure stateful {
    @required
    resource: String

    @required
    action: StatefulAction
}

@private
enum StatefulAction {
    READ
    WRITE
    DELETE
}
